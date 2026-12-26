import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import { getCache, setCache } from './storage.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const lichessPackFile = path.join(rootDir, 'data', 'lichess-pack.json');

const LICHESS_DAILY_TTL_MS = 6 * 60 * 60 * 1000;

export const THEME_LABELS_IT = {
  mateIn1: 'Matto in 1',
  mateIn2: 'Matto in 2',
  mateIn3: 'Matto in 3',
  mate: 'Scacco matto',
  fork: 'Forchetta',
  pin: 'Inchiodatura',
  skewer: 'Infilata',
  discoveredAttack: 'Attacco di scoperta',
  hangingPiece: 'Pezzo indifeso',
  endgame: 'Finali',
  sacrifice: 'Sacrificio',
  crushing: 'Vantaggio decisivo',
  advantage: 'Vantaggio',
  middlegame: 'Mediogioco',
  opening: 'Apertura',
  daily: 'Giornaliero Lichess',
};

export const CURATED_PUZZLES = [
  // === MATTO IN 1 (6 puzzle, 450-700) ===
  {
    id: 'lib_m1_1',
    title: 'Matto del corridoio',
    theme: 'mateIn1',
    themeLabel: 'Matto in 1',
    rating: 450,
    fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
    solutionUci: ['a1a8'],
    hint: 'Il re nero è intrappolato dietro i suoi stessi pedoni sull\'ottava traversa.',
    source: 'library',
  },
  {
    id: 'lib_m1_2',
    title: 'Il bacio della Regina',
    theme: 'mateIn1',
    themeLabel: 'Matto in 1',
    rating: 470,
    fen: '6k1/5ppp/4Q3/8/8/5N2/5PPP/6K1 w - - 0 1',
    solutionUci: ['e6e8'],
    hint: 'La regina può chiudere la partita direttamente sull\'ultima traversa.',
    source: 'library',
  },
  {
    id: 'lib_m1_3',
    title: 'Matto affogato classico',
    theme: 'mateIn1',
    themeLabel: 'Matto in 1',
    rating: 550,
    fen: '6rk/6pp/7N/8/8/8/5PPP/6K1 w - - 0 1',
    solutionUci: ['h6f7'],
    hint: 'Il cavallo colpisce senza essere catturabile: il re non ha case di fuga.',
    source: 'library',
  },
  {
    id: 'lib_m1_4',
    title: 'Bacio della morte in g7',
    theme: 'mateIn1',
    themeLabel: 'Matto in 1',
    rating: 500,
    fen: 'r1bqk2r/pppp1ppp/2n5/2b1p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 4',
    solutionUci: ['h5f7'],
    hint: 'La casa f7 è difesa solo dal re nero, e l\'alfiere in c4 sostiene la regina.',
    source: 'library',
  },
  {
    id: 'lib_m1_5',
    title: 'Matto dell\'imbecille (Nero)',
    theme: 'mateIn1',
    themeLabel: 'Matto in 1',
    rating: 460,
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',
    solutionUci: ['d8h4'],
    hint: 'Il Bianco ha aperto fatalmente la diagonale del Re con f3 e g4!',
    source: 'library',
  },
  {
    id: 'lib_m1_6',
    title: 'Matto su a8 con Regina e Alfiere',
    theme: 'mateIn1',
    themeLabel: 'Matto in 1',
    rating: 640,
    fen: '6k1/5p1p/5Bp1/8/8/5Q2/5PPP/6K1 w - - 0 1',
    solutionUci: ['f3a8'],
    hint: 'L\'alfiere in f6 toglie la fuga in g7: colpisci sull\'ottava traversa!',
    source: 'library',
  },

  // === MATTO IN 2 (5 puzzle, 750-1100) ===
  {
    id: 'lib_m2_1',
    title: 'Deviazione sulla traversa',
    theme: 'mateIn2',
    themeLabel: 'Matto in 2',
    rating: 780,
    fen: '3r2k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1',
    solutionUci: ['e2e8', 'd8e8', 'e1e8'],
    hint: 'Sacrifica la regina in e8 per deviare la torre difensiva e dare matto con la tua torre.',
    source: 'library',
  },
  {
    id: 'lib_m2_2',
    title: 'Deviazione della Regina nera',
    theme: 'mateIn2',
    themeLabel: 'Matto in 2',
    rating: 880,
    fen: '3q2k1/5ppp/8/8/8/4Q3/5PPP/4R1K1 w - - 0 1',
    solutionUci: ['e3e8', 'd8e8', 'e1e8'],
    hint: 'Offri la regina su e8: la regina nera è inchiodata alla difesa dell\'ultima traversa!',
    source: 'library',
  },
  {
    id: 'lib_m2_3',
    title: 'Sacrificio su d8',
    theme: 'mateIn2',
    themeLabel: 'Matto in 2',
    rating: 950,
    fen: 'r5k1/5ppp/8/8/8/3Q4/5PPP/3R2K1 w - - 0 1',
    solutionUci: ['d3d8', 'a8d8', 'd1d8'],
    hint: 'Entra di forza con la regina in d8: se il Nero cattura, chiudi con la torre.',
    source: 'library',
  },
  {
    id: 'lib_m2_4',
    title: 'Scala forzata con Alfiere in f6',
    theme: 'mateIn2',
    themeLabel: 'Matto in 2',
    rating: 820,
    fen: '6k1/5p2/5Bp1/8/8/5Q2/5PPP/6K1 w - - 0 1',
    solutionUci: ['f3a8', 'g8h7', 'a8h8'],
    hint: 'L\'alfiere controlla g7 e h8: spingi il re nell\'angolo con uno scacco sull\'ottava traversa!',
    source: 'library',
  },
  {
    id: 'lib_m2_5',
    title: 'Corridoio con Torre e Regina',
    theme: 'mateIn2',
    themeLabel: 'Matto in 2',
    rating: 1050,
    fen: '6k1/5p2/5Qp1/8/8/8/5PPP/4R1K1 w - - 0 1',
    solutionUci: ['e1e8', 'g8h7', 'e8h8'],
    hint: 'Spingi il Re nero in h7 con la torre e poi chiudi il matto in h8 protetto dalla regina!',
    source: 'library',
  },

  // === FORCHETTA (6 puzzle, 550-1100) ===
  {
    id: 'lib_fk_1',
    title: 'Forchetta reale col Cavallo',
    theme: 'fork',
    themeLabel: 'Forchetta',
    rating: 550,
    fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
    solutionUci: ['d5c7'],
    hint: 'Il cavallo può attaccare simultaneamente re e torre.',
    source: 'library',
  },
  {
    id: 'lib_fk_2',
    title: 'Forchetta di Re e Regina',
    theme: 'fork',
    themeLabel: 'Forchetta',
    rating: 620,
    fen: '3qk3/8/8/8/4N3/8/8/4K3 w - - 0 1',
    solutionUci: ['e4d6'],
    hint: 'Guarda la casa che attacca sia d8 che e8.',
    source: 'library',
  },
  {
    id: 'lib_fk_3',
    title: 'Forchetta su f7 classica',
    theme: 'fork',
    themeLabel: 'Forchetta',
    rating: 680,
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R w KQkq - 0 5',
    solutionUci: ['g5f7'],
    hint: 'Due pezzi attaccano f7: prendi con il cavallo per attaccare regina e torre.',
    source: 'library',
  },
  {
    id: 'lib_fk_4',
    title: 'Forchetta di pedone in centro',
    theme: 'fork',
    themeLabel: 'Forchetta',
    rating: 580,
    fen: '4k3/8/2n1b3/8/4P3/8/8/4K3 w - - 0 1',
    solutionUci: ['e4e5'],
    hint: 'Un semplice pedone può attaccare due pezzi contemporaneamente.',
    source: 'library',
  },
  {
    id: 'lib_fk_5',
    title: 'Forchetta di Regina sul re e la torre',
    theme: 'fork',
    themeLabel: 'Forchetta',
    rating: 760,
    fen: 'r3k3/8/8/8/8/8/4Q3/4K3 w - - 0 1',
    solutionUci: ['e2e4'],
    hint: 'Cerca uno scacco che attacchi contemporaneamente la torre indifesa in a8.',
    source: 'library',
  },
  {
    id: 'lib_fk_6',
    title: 'Forchetta di Cavallo in f6+',
    theme: 'fork',
    themeLabel: 'Forchetta',
    rating: 850,
    fen: '3qk2r/8/8/8/4N3/8/8/4K3 w - - 0 1',
    solutionUci: ['e4f6'],
    hint: 'Scacco al re con attacco sulla regina o torre.',
    source: 'library',
  },

  // === INCHIODATURA (5 puzzle, 650-1200) ===
  {
    id: 'lib_pn_1',
    title: 'Inchiodatura assoluta della Regina',
    theme: 'pin',
    themeLabel: 'Inchiodatura',
    rating: 650,
    fen: '4k3/4q3/8/8/8/8/4R3/4K3 w - - 0 1',
    solutionUci: ['e2e7'],
    hint: 'La regina è inchiodata al re sulla colonna e!',
    source: 'library',
  },
  {
    id: 'lib_pn_2',
    title: 'Inchioda la Regina al Re con l\'Alfiere',
    theme: 'pin',
    themeLabel: 'Inchiodatura',
    rating: 720,
    fen: '6k1/5q2/8/8/8/8/B7/6K1 w - - 0 1',
    solutionUci: ['a2f7'],
    hint: 'Sfrutta la diagonale a2-g8.',
    source: 'library',
  },
  {
    id: 'lib_pn_3',
    title: 'Attacca il pezzo inchiodato',
    theme: 'pin',
    themeLabel: 'Inchiodatura',
    rating: 800,
    fen: '4k3/4n3/8/8/2B5/8/4R3/4K3 w - - 0 1',
    solutionUci: ['c4b5'],
    hint: 'Il cavallo in e7 è inchiodato al re sulla colonna e.',
    source: 'library',
  },
  {
    id: 'lib_pn_4',
    title: 'Inchiodatura diagonale sulla Torre',
    theme: 'pin',
    themeLabel: 'Inchiodatura',
    rating: 780,
    fen: '6k1/8/4r3/8/8/1B6/8/6K1 w - - 0 1',
    solutionUci: ['b3e6'],
    hint: 'La torre in e6 è inchiodata sulla diagonale b3-g8.',
    source: 'library',
  },
  {
    id: 'lib_pn_5',
    title: 'Torre inchiodata al Re',
    theme: 'pin',
    themeLabel: 'Inchiodatura',
    rating: 900,
    fen: '4k3/4r3/8/8/8/8/4Q3/4K3 w - - 0 1',
    solutionUci: ['e2e7'],
    hint: 'La torre nera non può scappare perché è inchiodata sulla colonna e!',
    source: 'library',
  },

  // === INFILATA (4 puzzle, 750-1250) ===
  {
    id: 'lib_sk_1',
    title: 'Infilata di Torre su Re e Regina',
    theme: 'skewer',
    themeLabel: 'Infilata',
    rating: 750,
    fen: '4k2q/8/8/8/8/8/8/R3K3 w - - 0 1',
    solutionUci: ['a1a8'],
    hint: 'Dai scacco sull\'ottava traversa: quando il re si sposta, la regina cade.',
    source: 'library',
  },
  {
    id: 'lib_sk_2',
    title: 'Infilata d\'Alfiere sulla diagonale',
    theme: 'skewer',
    themeLabel: 'Infilata',
    rating: 820,
    fen: '7r/8/5k2/8/8/B7/8/4K3 w - - 0 1',
    solutionUci: ['a3b2'],
    hint: 'Piazza l\'alfiere sulla diagonale lunga per dare scacco al re e colpire la torre dietro!',
    source: 'library',
  },
  {
    id: 'lib_sk_3',
    title: 'Infilata di Regina sull\'ottava',
    theme: 'skewer',
    themeLabel: 'Infilata',
    rating: 860,
    fen: '4k2r/8/8/8/8/8/8/Q5K1 w - - 0 1',
    solutionUci: ['a1a8'],
    hint: 'Scacco sull\'ottava traversa: quando il Re si sposta, catturi la Torre in h8!',
    source: 'library',
  },
  {
    id: 'lib_sk_4',
    title: 'Infilata di Torre sulla colonna',
    theme: 'skewer',
    themeLabel: 'Infilata',
    rating: 790,
    fen: '3q4/8/3k4/8/8/8/8/R3K3 w - - 0 1',
    solutionUci: ['a1d1'],
    hint: 'Mettiti sulla colonna d per dare scacco al re e colpire la regina dietro.',
    source: 'library',
  },

  // === ATTACCO DI SCOPERTA (4 puzzle, 850-1300) ===
  {
    id: 'lib_da_1',
    title: 'Scacco di scoperta e conquista Regina',
    theme: 'discoveredAttack',
    themeLabel: 'Attacco di scoperta',
    rating: 880,
    fen: '3qk3/8/8/4N3/8/8/8/4R1K1 w - - 0 1',
    solutionUci: ['e5c6'],
    hint: 'Spostando il cavallo dai scacco con la torre e attacchi la regina.',
    source: 'library',
  },
  {
    id: 'lib_da_2',
    title: 'Scoperta d\'Alfiere sulla Torre',
    theme: 'discoveredAttack',
    themeLabel: 'Attacco di scoperta',
    rating: 920,
    fen: 'r3k3/8/8/4B3/8/8/8/4R1K1 w - - 0 1',
    solutionUci: ['e5c7'],
    hint: 'Sposta l\'alfiere liberando lo scacco della torre.',
    source: 'library',
  },
  {
    id: 'lib_da_3',
    title: 'Scacco di scoperta con cattura',
    theme: 'discoveredAttack',
    themeLabel: 'Attacco di scoperta',
    rating: 980,
    fen: '4k2r/8/8/4N3/8/8/8/4R1K1 w - - 0 1',
    solutionUci: ['e5g6'],
    hint: 'Spostando il cavallo liberi la torre e contemporaneamente attacchi la torre nera.',
    source: 'library',
  },
  {
    id: 'lib_da_4',
    title: 'Doppia minaccia di scoperta',
    theme: 'discoveredAttack',
    themeLabel: 'Attacco di scoperta',
    rating: 1080,
    fen: 'r3k3/4r3/8/8/3N4/8/8/4R1K1 w - - 0 1',
    solutionUci: ['d4c6'],
    hint: 'Muovi il cavallo attaccando la torre e scoprendo la colonna e.',
    source: 'library',
  },

  // === FINALI (3 puzzle, 700-1200) ===
  {
    id: 'lib_eg_1',
    title: 'Spingi il pedone a promozione',
    theme: 'endgame',
    themeLabel: 'Finali',
    rating: 700,
    fen: '8/P7/1K6/8/8/8/6k1/8 w - - 0 1',
    solutionUci: ['a7a8q'],
    hint: 'Nessun pezzo nero controlla la casa di promozione!',
    source: 'library',
  },
  {
    id: 'lib_eg_2',
    title: 'Opposizione vincente',
    theme: 'endgame',
    themeLabel: 'Finali',
    rating: 950,
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    solutionUci: ['e6d6'],
    hint: 'Sposta il re davanti o lateralmente mantenendo il controllo di e7/e8.',
    source: 'library',
  },
  {
    id: 'lib_eg_3',
    title: 'La regola del quadrato',
    theme: 'endgame',
    themeLabel: 'Finali',
    rating: 850,
    fen: '8/8/8/p7/8/8/5K2/7k w - - 0 1',
    solutionUci: ['f2e2'],
    hint: 'Avvicinati subito al pedone passato nero prima che diventi imprendibile.',
    source: 'library',
  },

  // === SACRIFICIO (3 puzzle, 1000-1450) ===
  {
    id: 'lib_sc_1',
    title: 'Deviazione con sacrificio di Regina',
    theme: 'sacrifice',
    themeLabel: 'Sacrificio',
    rating: 1120,
    fen: '5rk1/5ppp/8/8/8/4Q3/5PPP/4R1K1 w - - 0 1',
    solutionUci: ['e3e8', 'f8e8', 'e1e8'],
    hint: 'Offri la Regina in e8: dopo la cattura della torre, chiudi la partita sul corridoio!',
    source: 'library',
  },
  {
    id: 'lib_sc_2',
    title: 'Sacrificio sul punto f7',
    theme: 'sacrifice',
    themeLabel: 'Sacrificio',
    rating: 1050,
    fen: 'r1bqk2r/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    solutionUci: ['c4f7'],
    hint: 'Colpisci la casa più debole vicino al re nero non arroccato.',
    source: 'library',
  },
  {
    id: 'lib_sc_3',
    title: 'Sacrificio di Alfiere in h7',
    theme: 'sacrifice',
    themeLabel: 'Sacrificio',
    rating: 1280,
    fen: 'r1bq1rk1/pppn1ppp/4p3/3pP3/3P4/3B1N2/PPP2PPP/RNBQ1RK1 w - - 0 1',
    solutionUci: ['d3h7'],
    hint: 'Il classico "Regalo Greco": h7 è difeso solo dal re nero.',
    source: 'library',
  },
];

/**
 * Parses and fetches today's Lichess Daily Puzzle (cached 6h).
 */
export async function fetchLichessDailyPuzzle() {
  const cacheKey = 'lichess_daily_puzzle';
  const cached = getCache(cacheKey, LICHESS_DAILY_TTL_MS);
  if (cached) return cached;

  try {
    const res = await fetch('https://lichess.org/api/puzzle/daily', {
      headers: {
        'User-Agent': 'ChessCoachLocalMVP/1.0 (personal-local-use)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const pgn = data?.game?.pgn;
    const solution = data?.puzzle?.solution;
    const initialPly = data?.puzzle?.initialPly;
    if (!pgn || !Array.isArray(solution) || solution.length === 0) return null;

    // Replay tokens and locate exact ply where solution[0] is legal
    const rawTokens = pgn
      .replace(/\{[^}]*\}/g, '')
      .replace(/\d+\.(\.\.)?/g, '')
      .trim()
      .split(/\s+/)
      .filter((t) => t && !['1-0', '0-1', '1/2-1/2', '*'].includes(t));

    const firstUci = solution[0];
    const tryPly = (count) => {
      try {
        const chess = new Chess();
        let last = null;
        const limit = Math.max(0, Math.min(count, rawTokens.length));
        for (let i = 0; i < limit; i++) {
          const mv = chess.move(rawTokens[i]);
          if (!mv) return null;
          last = { from: mv.from, to: mv.to };
        }
        const from = firstUci.slice(0, 2);
        const to = firstUci.slice(2, 4);
        const promotion = firstUci.length > 4 ? firstUci[4] : undefined;
        const check = chess.move({ from, to, promotion });
        if (!check) return null;
        chess.undo();
        return { fen: chess.fen(), lastMove: last };
      } catch {
        return null;
      }
    };

    const candidates = [
      typeof initialPly === 'number' ? initialPly + 1 : rawTokens.length,
      typeof initialPly === 'number' ? initialPly : rawTokens.length,
      rawTokens.length,
      rawTokens.length - 1,
    ];

    let resolved = null;
    for (const c of candidates) {
      resolved = tryPly(c);
      if (resolved) break;
    }

    if (!resolved) return null;

    const themes = Array.isArray(data.puzzle.themes) ? data.puzzle.themes : [];
    const primaryTheme = themes[0] || 'daily';

    const daily = {
      id: `lichess_daily_${data.puzzle.id}`,
      lichessId: data.puzzle.id,
      title: `Puzzle del Giorno Lichess`,
      theme: 'daily',
      themeLabel: THEME_LABELS_IT[primaryTheme] || primaryTheme,
      rating: data.puzzle.rating || 1500,
      fen: resolved.fen,
      lastMove: resolved.lastMove,
      solutionUci: solution,
      hint: `Tema principale: ${THEME_LABELS_IT[primaryTheme] || primaryTheme}. Trova la sequenza forzata!`,
      source: 'lichess-daily',
    };

    setCache(cacheKey, daily);
    return daily;
  } catch (err) {
    console.warn('[puzzlesData] Failed fetching Lichess daily puzzle:', err.message);
    return null;
  }
}

export function loadLichessPack() {
  try {
    if (!fs.existsSync(lichessPackFile)) return [];
    const parsed = JSON.parse(fs.readFileSync(lichessPackFile, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function pickPrimaryTheme(themes = []) {
  const priority = [
    'mateIn1',
    'mateIn2',
    'fork',
    'pin',
    'skewer',
    'discoveredAttack',
    'hangingPiece',
    'sacrifice',
    'endgame',
    'opening',
    'crushing',
    'advantage',
  ];
  for (const p of priority) {
    if (themes.includes(p)) return p;
  }
  return themes[0] || 'crushing';
}

/**
 * Downloads and verifies real Lichess CC0 puzzles (400-1650 Elo) from Hugging Face Datasets Server.
 */
export async function syncLichessPuzzlePack({ targetAdd = 350, maxRating = 1650, maxBatches = 14 } = {}) {
  const existing = loadLichessPack();
  const seen = new Set(existing.map((p) => p.id));
  const added = [];

  // Choose varied starting offset based on current pack size so subsequent syncs fetch fresh puzzles
  let offset = (existing.length * 3) % 500000;
  const step = 137; // jump offset across batches for diverse themes/ratings

  for (let b = 0; b < maxBatches && added.length < targetAdd; b++) {
    const url = `https://datasets-server.huggingface.co/rows?dataset=Lichess%2Fchess-puzzles&config=default&split=train&offset=${offset}&length=100`;
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'ChessCoach360/1.0 (local-personal-use)' },
      });
      if (!res.ok) {
        console.warn(`[syncLichess] Batch ${b} HTTP ${res.status}`);
        if (res.status === 429) await new Promise((r) => setTimeout(r, 1200));
        else break;
      } else {
        const data = await res.json();
        const rows = Array.isArray(data.rows) ? data.rows : [];
        for (const item of rows) {
          const r = item.row;
          if (!r || !r.PuzzleId || !r.FEN || !r.Moves) continue;
          const rating = Number(r.Rating) || 0;
          if (rating < 400 || rating > maxRating) continue;
          const id = `lc_${r.PuzzleId}`;
          if (seen.has(id)) continue;

          const moveTokens = String(r.Moves).trim().split(/\s+/).filter(Boolean);
          if (moveTokens.length < 2) continue;

          // Validate trigger move + full solution sequence via chess.js
          try {
            const chess = new Chess(r.FEN);
            const trigger = moveTokens[0];
            const trigMv = chess.move({
              from: trigger.slice(0, 2),
              to: trigger.slice(2, 4),
              promotion: trigger.length > 4 ? trigger[4] : undefined,
            });
            if (!trigMv) continue;

            const startFen = chess.fen();
            const lastMove = { from: trigMv.from, to: trigMv.to };
            const solutionUci = moveTokens.slice(1);
            let valid = true;
            for (const uci of solutionUci) {
              if (!uci || uci.length < 4) {
                valid = false;
                break;
              }
              const mv = chess.move({
                from: uci.slice(0, 2),
                to: uci.slice(2, 4),
                promotion: uci.length > 4 ? uci[4] : undefined,
              });
              if (!mv) {
                valid = false;
                break;
              }
            }
            if (!valid) continue;

            const themes = Array.isArray(r.Themes) ? r.Themes : [];
            const theme = pickPrimaryTheme(themes);
            const themeLabel = THEME_LABELS_IT[theme] || theme;
            seen.add(id);
            added.push({
              id,
              lichessId: r.PuzzleId,
              title: `${themeLabel} #${r.PuzzleId}`,
              theme,
              themeLabel,
              rating,
              fen: startFen,
              lastMove,
              solutionUci,
              hint: `Tema tattico: ${themeLabel}. Cerca mosse forzate (scacchi, catture, attacchi)!`,
              source: 'lichess-pack',
            });
            if (added.length >= targetAdd) break;
          } catch {
            // skip malformed row
          }
        }
      }
    } catch (err) {
      console.warn(`[syncLichess] Batch ${b} error:`, err.message);
    }
    offset += step;
    await new Promise((r) => setTimeout(r, 180));
  }

  const merged = [...existing, ...added];
  fs.mkdirSync(path.dirname(lichessPackFile), { recursive: true });
  fs.writeFileSync(lichessPackFile, JSON.stringify(merged), 'utf8');
  return { addedCount: added.length, totalCount: merged.length };
}
