import { GoogleGenAI } from '@google/genai';

const CLASSIFICATION_IT = {
  book: 'Teoria',
  brilliant: 'Brillante',
  great: 'Grande mossa',
  best: 'Migliore',
  excellent: 'Eccellente',
  good: 'Buona',
  inaccuracy: 'Imprecisione',
  mistake: 'Errore',
  miss: 'Occasione persa',
  blunder: 'Sbaglio grave',
};

let workingConfig = null;
let lastError = null;

function getApiKey() {
  return (process.env.GEMINI_API_KEY || '').trim();
}

export function hasGeminiKey() {
  return getApiKey().length > 0;
}

function getCandidateConfigs() {
  const apiKey = getApiKey();
  if (!apiKey) return [];

  const envMode = (process.env.GEMINI_USE_VERTEXAI || 'auto').toLowerCase();

  const modes = [];
  if (envMode === 'true') {
    modes.push({ mode: 'vertex-express', vertexai: true });
  } else if (envMode === 'false') {
    modes.push({ mode: 'developer', vertexai: false });
  } else {
    // Developer API accepts both standard AI Studio keys and newer AQ.* keys;
    // fall back to Vertex AI Express Mode if needed.
    modes.push({ mode: 'developer', vertexai: false });
    modes.push({ mode: 'vertex-express', vertexai: true });
  }

  const rawModels = [
    process.env.GEMINI_MODEL || '',
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-2.5-flash',
    'gemini-2.0-flash',
  ].filter(Boolean);
  const models = [...new Set(rawModels)];

  const candidates = [];
  for (const m of modes) {
    for (const model of models) {
      candidates.push({ ...m, model });
    }
  }
  return candidates;
}

function createClient(vertexai) {
  const apiKey = getApiKey();
  if (vertexai) {
    return new GoogleGenAI({ vertexai: true, apiKey });
  }
  return new GoogleGenAI({ apiKey });
}

function extractText(response) {
  if (!response) return '';
  if (typeof response.text === 'string') return response.text;
  if (response.candidates?.[0]?.content?.parts) {
    return response.candidates[0].content.parts
      .map((p) => p.text || '')
      .join('')
      .trim();
  }
  return '';
}

function parseJsonFromText(text) {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      return JSON.parse(fenced[1].trim());
    }
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error('Risposta JSON non valida dal modello');
  }
}

async function generateWithFallback(contents, options = {}) {
  if (!hasGeminiKey()) {
    throw new Error('GEMINI_API_KEY non configurata nel file .env');
  }

  const tryConfig = async (cfg) => {
    const client = cfg.client || createClient(cfg.vertexai);
    const req = {
      model: cfg.model,
      contents,
    };
    if (options.systemInstruction || options.temperature !== undefined || options.responseMimeType) {
      req.config = {};
      if (options.systemInstruction) req.config.systemInstruction = options.systemInstruction;
      if (options.temperature !== undefined) req.config.temperature = options.temperature;
      if (options.responseMimeType) req.config.responseMimeType = options.responseMimeType;
    }
    const response = await client.models.generateContent(req);
    const text = extractText(response);
    if (!text) throw new Error('Risposta vuota dal modello Gemini');
    return { text, client };
  };

  if (workingConfig) {
    try {
      const { text } = await tryConfig(workingConfig);
      return { text, mode: workingConfig.mode, model: workingConfig.model };
    } catch (err) {
      console.warn(`[gemini] Cached config failed (${workingConfig.mode}/${workingConfig.model}):`, err.message);
      workingConfig = null;
    }
  }

  const candidates = getCandidateConfigs();
  let lastErr = null;
  for (const cand of candidates) {
    try {
      const { text, client } = await tryConfig(cand);
      workingConfig = { ...cand, client };
      lastError = null;
      return { text, mode: cand.mode, model: cand.model };
    } catch (err) {
      lastErr = err;
      const msg = (err?.message || String(err)).slice(0, 220);
      console.warn(`[gemini] Attempt failed (${cand.mode}/${cand.model}): ${msg}`);
    }
  }

  lastError = lastErr?.message || 'Impossibile connettersi a Gemini API';
  throw new Error(lastError);
}

export async function testGeminiConnection(force = false) {
  if (!hasGeminiKey()) {
    return {
      ok: false,
      configured: false,
      mode: null,
      model: null,
      message: 'GEMINI_API_KEY non configurata in .env',
    };
  }
  if (!force && workingConfig) {
    return {
      ok: true,
      configured: true,
      mode: workingConfig.mode,
      model: workingConfig.model,
      message: 'Connesso e operativo',
    };
  }
  try {
    const res = await generateWithFallback('Rispondi solo con: OK', { temperature: 0 });
    return {
      ok: true,
      configured: true,
      mode: res.mode,
      model: res.model,
      message: `Connesso (${res.mode} / ${res.model})`,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      mode: null,
      model: null,
      message: err.message,
    };
  }
}

function formatEval(ev) {
  if (!ev) return '0.0';
  if (ev.mate !== null && ev.mate !== undefined) {
    if (ev.mate === 0) return (ev.cp || 0) >= 0 ? '1-0' : '0-1';
    return ev.mate > 0 ? `#${ev.mate}` : `#-${Math.abs(ev.mate)}`;
  }
  const pawns = (ev.cp || 0) / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

function buildFallbackGameReview(payload) {
  const { userColor, whiteAcc, blackAcc, openingName, criticalMoves = [], resultLabel } = payload;
  const userAcc = userColor === 'white' ? whiteAcc : blackAcc;
  const moveComments = {};

  for (const m of criticalMoves) {
    const label = CLASSIFICATION_IT[m.classification] || m.classification;
    const before = formatEval(m.evalBefore);
    const after = formatEval(m.evalAfter);
    if (['blunder', 'mistake', 'miss', 'inaccuracy'].includes(m.classification)) {
      moveComments[String(m.ply)] = `${label}: ${m.san} ha portato la valutazione da ${before} a ${after}. Era preferibile ${m.bestMoveSan || 'la variante principale'}${m.pvSan ? ` (${m.pvSan.split(' ').slice(0, 4).join(' ')})` : ''}.`;
    } else if (m.classification === 'brilliant' || m.classification === 'great') {
      moveComments[String(m.ply)] = `${label}! ${m.san} mantiene la valutazione a ${after} ed è chiaramente superiore alle alternative.`;
    } else {
      moveComments[String(m.ply)] = `${label}: ${m.san} (${after}).`;
    }
  }

  return {
    source: 'stockfish-fallback',
    generatedAt: new Date().toISOString(),
    summary: `Partita nell'apertura ${openingName || 'sconosciuta'} (${resultLabel || 'conclusa'}). La tua precisione è stata del ${Math.round(userAcc || 0)}%. (Commento generato automaticamente da Stockfish perché Gemini non era raggiungibile.)`,
    strengths: [
      userAcc >= 75 ? 'Precisione generale solida durante la partita.' : 'Hai trovato alcune mosse coerenti nei momenti chiave.',
    ],
    improvements: [
      'Rivedi gli errori critici evidenziati nella lista mosse usando la modalità "Riprova errore".',
    ],
    moveComments,
  };
}

export async function generateGameCoachReview(payload) {
  const {
    userUsername,
    userColor,
    userRating,
    opponentUsername,
    opponentRating,
    openingName,
    timeClass,
    resultLabel,
    whiteAcc,
    blackAcc,
    phaseAcc,
    criticalMoves = [],
  } = payload;

  if (!hasGeminiKey()) {
    return buildFallbackGameReview(payload);
  }

  const movesText = criticalMoves
    .map((m) => {
      const side = m.color === 'w' ? 'Bianco' : 'Nero';
      const cls = CLASSIFICATION_IT[m.classification] || m.classification;
      const clock = m.clockSec != null ? ` | tempo rimasto: ${Math.floor(m.clockSec / 60)}:${String(Math.floor(m.clockSec % 60)).padStart(2, '0')}` : '';
      return `- ply ${m.ply} (${m.moveNumber}${m.color === 'w' ? '.' : '...'} ${m.san}, ${side}${m.isUser ? ' [UTENTE]' : ' [AVVERSARIO]'}) | classificazione: ${cls} | eval: ${formatEval(m.evalBefore)} -> ${formatEval(m.evalAfter)} | perdita: ${Math.round(m.winLoss || 0)}% | migliore: ${m.bestMoveSan || '-'} | PV Stockfish: ${m.pvSan || '-'}${clock} | FEN prima: ${m.fenBefore}`;
    })
    .join('\n');

  const userPrompt = `Sei un coach di scacchi italiano esperto, chiaro, incoraggiante ma diretto (stile Game Review di Chess.com Diamond).
Analizza questa partita basandoti ESCLUSIVAMENTE sui dati calcolati da Stockfish forniti qui sotto. NON inventare tattiche o mosse che contraddicono Stockfish o la valutazione data.

Dati partita:
- Giocatore seguito: ${userUsername || 'Utente'} (${userColor === 'white' ? 'Bianco' : 'Nero'}, Elo ${userRating || '?'}) vs ${opponentUsername || 'Avversario'} (Elo ${opponentRating || '?'})
- Cadenza: ${timeClass || 'rapid'} | Esito per l'utente: ${resultLabel || '-'}
- Apertura: ${openingName || 'Sconosciuta'}
- Precisione Stockfish: Bianco ${Math.round(whiteAcc || 0)}% | Nero ${Math.round(blackAcc || 0)}%
- Precisione fasi utente: Apertura ${phaseAcc?.opening != null ? Math.round(phaseAcc.opening) + '%' : 'N/D'}, Mediogioco ${phaseAcc?.middlegame != null ? Math.round(phaseAcc.middlegame) + '%' : 'N/D'}, Finale ${phaseAcc?.endgame != null ? Math.round(phaseAcc.endgame) + '%' : 'N/D'}

Momenti critici (con eval dal punto di vista del Bianco):
${movesText || 'Nessun momento critico rilevato.'}

Restituisci SOLO un oggetto JSON valido con questa struttura esatta:
{
  "summary": "2-3 frasi coinvolgenti e concrete sull'andamento della partita dell'utente.",
  "strengths": ["1-2 punti di forza specifici visti nella partita"],
  "improvements": ["2 punti concreti su cui lavorare (es. tattica, aperture, gestione tempo, finali)"],
  "moveComments": {
    "<numero_ply>": "Commento conciso (1-2 frasi) in italiano che spiega perché la mossa è stata buona o sbagliata usando la mossa migliore/PV di Stockfish."
  }
}
Includi una voce in moveComments per ogni ply elencato sopra.`;

  try {
    const res = await generateWithFallback(userPrompt, {
      temperature: 0.4,
      responseMimeType: 'application/json',
    });
    const parsed = parseJsonFromText(res.text);
    const moveComments = {};
    if (parsed.moveComments && typeof parsed.moveComments === 'object') {
      for (const [k, v] of Object.entries(parsed.moveComments)) {
        if (typeof v === 'string') moveComments[String(k)] = v;
      }
    }
    return {
      source: 'gemini',
      model: res.model,
      mode: res.mode,
      generatedAt: new Date().toISOString(),
      summary: typeof parsed.summary === 'string' ? parsed.summary : '',
      strengths: Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 4) : [],
      improvements: Array.isArray(parsed.improvements) ? parsed.improvements.slice(0, 4) : [],
      moveComments,
    };
  } catch (err) {
    console.warn('[gemini] generateGameCoachReview failed, using fallback:', err.message);
    const fb = buildFallbackGameReview(payload);
    fb.error = err.message;
    return fb;
  }
}

/**
 * Generates a concise Italian comment for EVERY move in the game, chunked in batches of ~24 plies.
 */
export async function generateFullGameMoveComments(payload) {
  const { openingName, userColor, moves = [] } = payload;
  const moveComments = {};

  if (!hasGeminiKey()) {
    for (const m of moves) {
      const cls = CLASSIFICATION_IT[m.classification] || m.classification;
      moveComments[String(m.ply)] = `${cls}: ${m.san} (${formatEval(m.evalAfter)})${m.bestMoveSan && m.bestMoveSan !== m.san ? `. Meglio: ${m.bestMoveSan}.` : ''}`;
    }
    return { source: 'stockfish-fallback', moveComments };
  }

  const chunkSize = 24;
  let usedModel = null;
  for (let i = 0; i < moves.length; i += chunkSize) {
    const chunk = moves.slice(i, i + chunkSize);
    const lines = chunk
      .map((m) => {
        const cls = CLASSIFICATION_IT[m.classification] || m.classification;
        return `ply ${m.ply} (${m.moveNumber}${m.color === 'w' ? '.' : '...'} ${m.san}, ${m.isUser ? 'UTENTE' : 'AVV'}) | ${cls} | eval ${formatEval(m.evalBefore)}->${formatEval(m.evalAfter)} | migliore: ${m.bestMoveSan || '-'} | PV: ${(m.pvSan || '').split(' ').slice(0, 4).join(' ')}`;
      })
      .join('\n');

    const prompt = `Sei un coach di scacchi italiano. Per OGNI mossa dell'elenco qui sotto scrivi una frase breve, chiara e didattica (max 18-22 parole) basata ESCLUSIVAMENTE sui dati di Stockfish forniti.
Apertura: ${openingName || 'Sconosciuta'} | Utente: ${userColor === 'white' ? 'Bianco' : 'Nero'}

Mosse:
${lines}

Restituisci SOLO un oggetto JSON valido con chiave "moveComments":
{
  "moveComments": {
    "<ply>": "Breve commento in italiano"
  }
}`;

    try {
      const res = await generateWithFallback(prompt, {
        temperature: 0.35,
        responseMimeType: 'application/json',
      });
      usedModel = res.model;
      const parsed = parseJsonFromText(res.text);
      if (parsed.moveComments && typeof parsed.moveComments === 'object') {
        for (const [k, v] of Object.entries(parsed.moveComments)) {
          if (typeof v === 'string' && v.trim()) {
            moveComments[String(k)] = v.trim();
          }
        }
      }
    } catch (err) {
      console.warn(`[gemini] Full-game chunk ${i}-${i + chunkSize} failed:`, err.message);
      for (const m of chunk) {
        if (!moveComments[String(m.ply)]) {
          const cls = CLASSIFICATION_IT[m.classification] || m.classification;
          moveComments[String(m.ply)] = `${cls}: ${m.san} (${formatEval(m.evalAfter)})${m.bestMoveSan && m.bestMoveSan !== m.san ? `. Alternativa: ${m.bestMoveSan}.` : ''}`;
        }
      }
    }
  }

  return {
    source: usedModel ? 'gemini' : 'stockfish-fallback',
    model: usedModel || undefined,
    moveComments,
  };
}

export async function explainSingleMove(payload) {
  const {
    fenBefore,
    fenAfter,
    moveNumber,
    color,
    san,
    classification,
    evalBefore,
    evalAfter,
    bestMoveSan,
    pvSan,
    openingName,
    userColor,
    question,
  } = payload;

  const fallback = () => {
    const cls = CLASSIFICATION_IT[classification] || classification || 'Mossa';
    return {
      source: 'stockfish-fallback',
      explanation: `${cls}: ${moveNumber}${color === 'w' ? '.' : '...'} ${san}. La valutazione è passata da ${formatEval(evalBefore)} a ${formatEval(evalAfter)}.${bestMoveSan && bestMoveSan !== san ? ` Stockfish preferiva ${bestMoveSan}${pvSan ? ` (linea: ${pvSan.split(' ').slice(0, 5).join(' ')})` : ''}.` : ''}`,
    };
  };

  if (!hasGeminiKey()) return fallback();

  const prompt = `Sei un coach di scacchi italiano. Rispondi in modo chiaro, sintetico (2-4 frasi), didattico e senza inventare mosse contrarie a Stockfish.

Contesto:
- Apertura: ${openingName || 'Sconosciuta'} | L'utente gioca col ${userColor === 'white' ? 'Bianco' : 'Nero'}
- Mossa esaminata: ${moveNumber}${color === 'w' ? '.' : '...'} ${san} (classificazione: ${CLASSIFICATION_IT[classification] || classification})
- FEN prima: ${fenBefore || '-'}
- FEN dopo: ${fenAfter || '-'}
- Eval (punto di vista Bianco): prima ${formatEval(evalBefore)}, dopo ${formatEval(evalAfter)}
- Miglior mossa Stockfish: ${bestMoveSan || '-'}
- Variante principale (PV) da prima della mossa: ${pvSan || '-'}

${question ? `Domanda specifica dell'utente: "${question}"` : 'Spiega chiaramente perché questa mossa è buona o sbagliata e qual era il piano migliore secondo Stockfish.'}`;

  try {
    const res = await generateWithFallback(prompt, { temperature: 0.35 });
    return {
      source: 'gemini',
      model: res.model,
      explanation: res.text.trim(),
    };
  } catch (err) {
    console.warn('[gemini] explainSingleMove failed:', err.message);
    const fb = fallback();
    fb.error = err.message;
    return fb;
  }
}

export async function explainPuzzleSolution(payload) {
  const { fen, solutionSan, theme, playedSan, question } = payload;

  if (!hasGeminiKey()) {
    return {
      source: 'stockfish-fallback',
      explanation: `Tema: ${theme || 'Tattica'}. La sequenza vincente è ${solutionSan || '-'}. Cerca sempre scacchi, catture e attacchi prima di muovere!`,
    };
  }

  const prompt = `Sei un coach di scacchi italiano. Spiega in 2-3 frasi semplici, concrete e didattiche il motivo tattico di questo puzzle.
Non contraddire la soluzione indicata.

Dati:
- FEN iniziale: ${fen}
- Tema tattico: ${theme || 'Tattica'}
- Sequenza vincente (SAN): ${solutionSan || '-'}
${playedSan ? `- Errore giocato dall'utente: ${playedSan}` : ''}
${question ? `- Domanda utente: "${question}"` : ''}`;

  try {
    const res = await generateWithFallback(prompt, { temperature: 0.35 });
    return {
      source: 'gemini',
      model: res.model,
      explanation: res.text.trim(),
    };
  } catch (err) {
    return {
      source: 'stockfish-fallback',
      error: err.message,
      explanation: `Tema: ${theme || 'Tattica'}. La soluzione è ${solutionSan || '-'}.`,
    };
  }
}

export async function generateCustomLesson(payload) {
  const { topic, username, rating, weakAreas = [] } = payload;
  if (!hasGeminiKey()) {
    throw new Error('GEMINI_API_KEY non configurata in .env');
  }

  const prompt = `Sei un maestro di scacchi italiano. Crea una lezione chiara, pratica e adatta al livello del giocatore su questo argomento.

Profilo giocatore:
- Username: ${username || 'Giocatore'}
- Rating indicativo: ${rating || '400-800'}
- Argomento richiesto: "${topic}"
${weakAreas.length > 0 ? `- Aree deboli emerse: ${weakAreas.join(', ')}` : ''}

Restituisci SOLO un oggetto JSON valido con questa struttura esatta:
{
  "title": "Titolo accattivante in italiano",
  "overview": "Spiegazione chiara di 3-4 frasi dell'idea fondamentale.",
  "keyRules": ["Regola pratica 1", "Regola pratica 2", "Regola pratica 3"],
  "commonMistakes": ["Errore tipico 1 e come evitarlo", "Errore tipico 2 e come evitarlo"],
  "checklist": ["Domanda rapida prima di ogni mossa 1", "Domanda 2", "Domanda 3"],
  "practiceTip": "Un esercizio concreto da fare nelle prossime 3 partite."
}`;

  const res = await generateWithFallback(prompt, {
    temperature: 0.5,
    responseMimeType: 'application/json',
  });
  const parsed = parseJsonFromText(res.text);
  return {
    id: `custom_${Date.now()}`,
    topic,
    title: parsed.title || topic,
    overview: parsed.overview || '',
    keyRules: Array.isArray(parsed.keyRules) ? parsed.keyRules : [],
    commonMistakes: Array.isArray(parsed.commonMistakes) ? parsed.commonMistakes : [],
    checklist: Array.isArray(parsed.checklist) ? parsed.checklist : [],
    practiceTip: parsed.practiceTip || '',
    model: res.model,
    createdAt: new Date().toISOString(),
  };
}

export async function generateInsightsPlan(statsPayload) {
  if (!hasGeminiKey()) {
    return {
      source: 'stockfish-fallback',
      plan: 'Imposta GEMINI_API_KEY nel file .env per ricevere un piano di miglioramento personalizzato generato dal Coach AI.',
      priorities: ['Analizza più partite con Stockfish', 'Allena i puzzle generati dai tuoi errori'],
    };
  }

  const prompt = `Sei un coach di scacchi italiano. Crea un piano di miglioramento pratico e personalizzato basato sulle vere statistiche di questo giocatore di Chess.com.

Statistiche aggregate:
${JSON.stringify(statsPayload, null, 2)}

Restituisci SOLO un oggetto JSON valido con questa struttura:
{
  "headline": "Frase sintetica che fotografa lo stato attuale del giocatore",
  "plan": "Paragrafo di 3-5 frasi chiaro e concreto su dove concentrare gli allenamenti questa settimana.",
  "priorities": ["Priorità 1 concreta e misurabile", "Priorità 2", "Priorità 3"],
  "openingAdvice": "1-2 frasi specifiche sulle aperture viste nei dati.",
  "timeAdvice": "1-2 frasi specifiche sulla gestione del tempo."
}`;

  try {
    const res = await generateWithFallback(prompt, {
      temperature: 0.45,
      responseMimeType: 'application/json',
    });
    const parsed = parseJsonFromText(res.text);
    return {
      source: 'gemini',
      model: res.model,
      generatedAt: new Date().toISOString(),
      headline: parsed.headline || '',
      plan: parsed.plan || '',
      priorities: Array.isArray(parsed.priorities) ? parsed.priorities : [],
      openingAdvice: parsed.openingAdvice || '',
      timeAdvice: parsed.timeAdvice || '',
    };
  } catch (err) {
    console.warn('[gemini] generateInsightsPlan failed:', err.message);
    return {
      source: 'stockfish-fallback',
      error: err.message,
      headline: 'Coach AI temporaneamente non disponibile',
      plan: 'Controlla la chiave API in .env o riprova tra poco. Nel frattempo usa i grafici qui sopra e la sezione Puzzle per allenarti sui tuoi errori reali.',
      priorities: ['Rivedi i tuoi sbagli gravi più frequenti', 'Lavora sulle aperture con winrate più basso'],
      openingAdvice: '',
      timeAdvice: '',
    };
  }
}
