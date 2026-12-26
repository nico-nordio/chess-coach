import React, { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import {
  GraduationCap,
  Swords,
  CheckCircle2,
  XCircle,
  Sparkles,
  Loader2,
  Lightbulb,
  Undo2,
  Flag,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Play,
  Eye,
} from 'lucide-react';
import type {
  BoardTheme,
  CustomGeminiLesson,
  EngineEval,
  GameRecord,
  InteractiveLesson,
  NotationLang,
  UserColor,
} from '../types/chess';
import { getSharedStockfish } from '../engine/stockfishClient';
import { formatSan } from '../utils/notation';
import { playChessSound, soundForSan } from '../utils/sound';
import { ChessBoard, type BoardArrow } from './ChessBoard';
import { EvalBar } from './EvalBar';
import { MaterialBar } from './MaterialBar';
import { OpeningsView } from './OpeningsView';

interface AcademyViewProps {
  username: string;
  userRating: number;
  games: GameRecord[];
  boardTheme: BoardTheme;
  notationLang: NotationLang;
  onSaveAndAnalyzeSparring: (payload: {
    pgn: string;
    userColor: UserColor;
    opponentUsername: string;
    opponentRating: number;
    result: string;
  }) => Promise<void>;
}

const BOT_ELOS = [400, 600, 800, 1000, 1200, 1400, 1600];
const QUICK_TOPICS = [
  'Come non regalare pezzi',
  'Aperture semplici col Bianco',
  'Gestione del tempo in Rapid',
  'Come convertire un pezzo di vantaggio',
  'Difendersi dagli attacchi di Regina',
  'Finali di Torre base',
];

export const AcademyView: React.FC<AcademyViewProps> = ({
  username,
  userRating,
  games,
  boardTheme,
  notationLang,
  onSaveAndAnalyzeSparring,
}) => {
  const [subTab, setSubTab] = useState<'lessons' | 'openings' | 'sparring'>('lessons');

  // === LESSONS STATE ===
  const [lessons, setLessons] = useState<InteractiveLesson[]>([]);
  const [customLessons, setCustomLessons] = useState<CustomGeminiLesson[]>([]);
  const [loadingLessons, setLoadingLessons] = useState(true);
  const [activeLesson, setActiveLesson] = useState<InteractiveLesson | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [lessonFen, setLessonFen] = useState('');
  const [lessonFeedback, setLessonFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [lessonHint, setLessonHint] = useState(false);

  // Custom Gemini lesson generator
  const [topicInput, setTopicInput] = useState('');
  const [generatingLesson, setGeneratingLesson] = useState(false);
  const [selectedCustom, setSelectedCustom] = useState<CustomGeminiLesson | null>(null);

  // === SPARRING BOT STATE ===
  const [botElo, setBotElo] = useState(600);
  const [colorChoice, setColorChoice] = useState<'white' | 'black' | 'random'>('white');
  const [userColor, setUserColor] = useState<UserColor>('white');
  const [coachAssist, setCoachAssist] = useState(true);
  const [gameActive, setGameActive] = useState(false);
  const [sparringChess, setSparringChess] = useState(() => new Chess());
  const [sparringFen, setSparringFen] = useState(() => new Chess().fen());
  const [sparringMoves, setSparringMoves] = useState<string[]>([]);
  const [sparringLastMove, setSparringLastMove] = useState<{ from: string; to: string } | null>(null);
  const [botThinking, setBotThinking] = useState(false);
  const [gameOverText, setGameOverText] = useState<string | null>(null);
  const [gameResultStr, setGameResultStr] = useState<string>('*');
  const [liveEval, setLiveEval] = useState<EngineEval | null>(null);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);
  const [savingSparring, setSavingSparring] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/lessons');
        if (res.ok) {
          const data = await res.json();
          setLessons(Array.isArray(data.lessons) ? data.lessons : []);
          setCustomLessons(Array.isArray(data.customLessons) ? data.customLessons : []);
        }
      } finally {
        setLoadingLessons(false);
      }
    })();
  }, []);

  const openLesson = (lesson: InteractiveLesson) => {
    setActiveLesson(lesson);
    setStepIdx(0);
    setLessonFen(lesson.steps[0].fen);
    setLessonFeedback(null);
    setLessonHint(false);
    setSelectedCustom(null);
  };

  const goLessonStep = (idx: number) => {
    if (!activeLesson) return;
    const clamped = Math.max(0, Math.min(idx, activeLesson.steps.length - 1));
    setStepIdx(clamped);
    setLessonFen(activeLesson.steps[clamped].fen);
    setLessonFeedback(null);
    setLessonHint(false);
  };

  const completeLesson = async (id: string) => {
    setLessons((prev) => prev.map((l) => (l.id === id ? { ...l, completed: true } : l)));
    try {
      await fetch(`/api/lessons/${encodeURIComponent(id)}/complete`, { method: 'POST' });
    } catch {
      // ignore
    }
  };

  const handleLessonMove = (from: string, to: string, promotion?: string) => {
    if (!activeLesson) return false;
    const step = activeLesson.steps[stepIdx];
    if (!step?.challenge || lessonFeedback?.ok) return false;
    try {
      const c = new Chess(lessonFen);
      const mv = c.move({ from, to, promotion });
      if (!mv) return false;
      const uci = `${from}${to}${promotion || ''}`;
      if (step.challenge.validUci.some((v) => v.toLowerCase() === uci.toLowerCase())) {
        playChessSound('correct');
        setLessonFen(c.fen());
        setLessonFeedback({ ok: true, text: step.challenge.successText });
        if (stepIdx === activeLesson.steps.length - 1) {
          completeLesson(activeLesson.id);
        }
        return true;
      } else {
        playChessSound('wrong');
        setLessonFeedback({
          ok: false,
          text: `${mv.san} non è la mossa richiesta per questo esercizio. Riprova!`,
        });
        return false;
      }
    } catch {
      return false;
    }
  };

  const handleGenerateCustomLesson = async (topic: string) => {
    const clean = topic.trim();
    if (!clean || generatingLesson) return;
    setGeneratingLesson(true);
    try {
      const res = await fetch('/api/coach/lesson', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: clean,
          username,
          rating: userRating || 500,
        }),
      });
      if (res.ok) {
        const created: CustomGeminiLesson = await res.json();
        setCustomLessons((prev) => [created, ...prev]);
        setSelectedCustom(created);
        setActiveLesson(null);
        setTopicInput('');
      }
    } finally {
      setGeneratingLesson(false);
    }
  };

  // === SPARRING BOT FUNCTIONS ===
  const checkGameOver = (c: Chess) => {
    if (c.isCheckmate()) {
      const loser = c.turn();
      const res = loser === 'b' ? '1-0' : '0-1';
      const userWon =
        (loser === 'b' && userColor === 'white') || (loser === 'w' && userColor === 'black');
      setGameResultStr(res);
      setGameOverText(userWon ? 'Scacco matto! Hai vinto! 🎉' : 'Scacco matto! Ha vinto il Bot.');
      setGameActive(false);
      playChessSound('gameEnd');
      return true;
    }
    if (c.isDraw() || c.isStalemate() || c.isThreefoldRepetition() || c.isInsufficientMaterial()) {
      setGameResultStr('1/2-1/2');
      setGameOverText('Patta!');
      setGameActive(false);
      playChessSound('gameEnd');
      return true;
    }
    return false;
  };

  const triggerBotMove = async (c: Chess, elo: number) => {
    setBotThinking(true);
    setHintArrow(null);
    try {
      const engine = getSharedStockfish();
      const uci = await engine.getBotMove(c.fen(), elo);
      if (!uci || uci.length < 4) return;
      const clone = new Chess();
      clone.loadPgn(c.pgn());
      const mv = clone.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      if (mv) {
        playChessSound(soundForSan(mv.san));
        setSparringChess(clone);
        setSparringFen(clone.fen());
        setSparringMoves(clone.history());
        setSparringLastMove({ from: mv.from, to: mv.to });
        if (!checkGameOver(clone) && coachAssist) {
          engine.evaluatePosition(clone.fen(), 10, 1).then(setLiveEval).catch(() => {});
        }
      }
    } finally {
      setBotThinking(false);
    }
  };

  const startSparring = () => {
    const resolvedColor: UserColor =
      colorChoice === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : colorChoice;
    const c = new Chess();
    setUserColor(resolvedColor);
    setSparringChess(c);
    setSparringFen(c.fen());
    setSparringMoves([]);
    setSparringLastMove(null);
    setGameOverText(null);
    setGameResultStr('*');
    setLiveEval(null);
    setHintArrow(null);
    setGameActive(true);
    if (resolvedColor === 'black') {
      window.setTimeout(() => triggerBotMove(c, botElo), 300);
    }
  };

  const handleSparringMove = (from: string, to: string, promotion?: string) => {
    if (!gameActive || botThinking) return false;
    const myTurnChar = userColor === 'white' ? 'w' : 'b';
    if (sparringChess.turn() !== myTurnChar) return false;
    try {
      const clone = new Chess();
      clone.loadPgn(sparringChess.pgn());
      const mv = clone.move({ from, to, promotion });
      if (!mv) return false;
      playChessSound(soundForSan(mv.san));
      setSparringChess(clone);
      setSparringFen(clone.fen());
      setSparringMoves(clone.history());
      setSparringLastMove({ from, to });
      setHintArrow(null);

      if (!checkGameOver(clone)) {
        window.setTimeout(() => triggerBotMove(clone, botElo), 260);
      }
      return true;
    } catch {
      return false;
    }
  };

  const handleUndoSparring = () => {
    if (!gameActive || botThinking || sparringMoves.length === 0) return;
    const clone = new Chess();
    clone.loadPgn(sparringChess.pgn());
    // Undo bot move + user move when possible
    clone.undo();
    if (clone.turn() !== (userColor === 'white' ? 'w' : 'b')) {
      clone.undo();
    }
    setSparringChess(clone);
    setSparringFen(clone.fen());
    setSparringMoves(clone.history());
    setSparringLastMove(null);
    setHintArrow(null);
  };

  const handleShowHint = async () => {
    if (!gameActive || botThinking) return;
    try {
      const ev = await getSharedStockfish().evaluatePosition(sparringFen, 11, 1);
      setLiveEval(ev);
      if (ev.bestMoveUci && ev.bestMoveUci.length >= 4) {
        setHintArrow({
          from: ev.bestMoveUci.slice(0, 2),
          to: ev.bestMoveUci.slice(2, 4),
          color: 'rgba(16, 185, 129, 0.9)',
        });
      }
    } catch {
      // ignore
    }
  };

  const handleResign = () => {
    if (!gameActive) return;
    setGameResultStr(userColor === 'white' ? '0-1' : '1-0');
    setGameOverText('Hai abbandonato la partita.');
    setGameActive(false);
  };

  const handleSaveAndReview = async () => {
    if (sparringMoves.length === 0 || savingSparring) return;
    setSavingSparring(true);
    try {
      const clone = new Chess();
      clone.loadPgn(sparringChess.pgn());
      clone.header('Event', `Sparring vs Bot ${botElo}`);
      clone.header('White', userColor === 'white' ? username : `CoachBot-${botElo}`);
      clone.header('Black', userColor === 'black' ? username : `CoachBot-${botElo}`);
      clone.header('Result', gameResultStr);
      await onSaveAndAnalyzeSparring({
        pgn: clone.pgn(),
        userColor,
        opponentUsername: `CoachBot-${botElo}`,
        opponentRating: botElo,
        result: gameResultStr,
      });
    } finally {
      setSavingSparring(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-[#151b22] px-4 py-3">
        <button
          type="button"
          onClick={() => setSubTab('lessons')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            subTab === 'lessons'
              ? 'bg-emerald-600 text-white'
              : 'border border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
          }`}
        >
          <GraduationCap className="h-4 w-4" />
          Lezioni Interattive &amp; Coach AI
        </button>
        <button
          type="button"
          onClick={() => setSubTab('openings')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            subTab === 'openings'
              ? 'bg-emerald-600 text-white'
              : 'border border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
          }`}
        >
          <BookOpen className="h-4 w-4" />
          Opening Explorer &amp; Trainer
        </button>
        <button
          type="button"
          onClick={() => setSubTab('sparring')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            subTab === 'sparring'
              ? 'bg-emerald-600 text-white'
              : 'border border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
          }`}
        >
          <Swords className="h-4 w-4" />
          Sparring vs Bot Adattivo
        </button>
      </div>

      {/* === OPENINGS EXPLORER & TRAINER === */}
      {subTab === 'openings' && (
        <OpeningsView
          games={games}
          boardTheme={boardTheme}
          notationLang={notationLang}
        />
      )}

      {/* === LESSONS === */}
      {subTab === 'lessons' && (
        <div className="space-y-5">
          {activeLesson ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setActiveLesson(null)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                <ChevronLeft className="h-4 w-4" />
                Tutte le lezioni
              </button>

              <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,500px)_1fr]">
                <div className="mx-auto w-full max-w-[500px]">
                  <ChessBoard
                    fen={lessonFen}
                    flipped={new Chess(activeLesson.steps[stepIdx].fen).turn() === 'b'}
                    interactive={Boolean(activeLesson.steps[stepIdx].challenge) && !lessonFeedback?.ok}
                    theme={boardTheme}
                    arrows={
                      lessonFeedback?.ok
                        ? []
                        : activeLesson.steps[stepIdx].arrows || []
                    }
                    onMove={handleLessonMove}
                  />
                </div>
                <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#151b22] p-5">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-300">
                        {activeLesson.category}
                      </span>
                      <span>
                        Step {stepIdx + 1} / {activeLesson.steps.length}
                      </span>
                    </div>
                    <h3 className="mt-2 text-xl font-bold text-white">
                      {activeLesson.steps[stepIdx].title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-200">
                      {activeLesson.steps[stepIdx].text}
                    </p>
                  </div>

                  {activeLesson.steps[stepIdx].challenge && (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100">
                      <strong className="text-amber-300">Prova tu sulla scacchiera:</strong>{' '}
                      {activeLesson.steps[stepIdx].challenge!.prompt}
                    </div>
                  )}

                  {lessonFeedback && (
                    <div
                      className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                        lessonFeedback.ok
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                          : 'border-red-500/40 bg-red-500/10 text-red-200'
                      }`}
                    >
                      {lessonFeedback.ok ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                      ) : (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      )}
                      {lessonFeedback.text}
                    </div>
                  )}

                  {lessonHint && activeLesson.steps[stepIdx].challenge && (
                    <div className="rounded-xl border border-slate-700 bg-[#0f1419] p-3 text-xs text-slate-300">
                      <strong className="text-amber-300">Suggerimento:</strong>{' '}
                      {activeLesson.steps[stepIdx].challenge!.hint}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => goLessonStep(stepIdx - 1)}
                        disabled={stepIdx === 0}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 disabled:opacity-40"
                      >
                        <ChevronLeft className="h-4 w-4" />
                        Indietro
                      </button>
                      {activeLesson.steps[stepIdx].challenge && !lessonFeedback?.ok && (
                        <button
                          type="button"
                          onClick={() => setLessonHint(true)}
                          className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300"
                        >
                          <Lightbulb className="h-3.5 w-3.5" />
                          Indizio
                        </button>
                      )}
                    </div>

                    {stepIdx < activeLesson.steps.length - 1 ? (
                      <button
                        type="button"
                        onClick={() => goLessonStep(stepIdx + 1)}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        Avanti
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          completeLesson(activeLesson.id);
                          setActiveLesson(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Completa lezione
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Custom Gemini Lesson Generator */}
              <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-[#15221e] to-[#151b22] p-5">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="h-5 w-5 text-emerald-400" />
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Genera una Lezione su Misura con Gemini
                    </h3>
                    <p className="text-xs text-slate-400">
                      Chiedi qualsiasi argomento e il Coach AI creerà una mini-guida adattata al tuo livello ({userRating || '~500'} Elo).
                    </p>
                  </div>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleGenerateCustomLesson(topicInput);
                  }}
                  className="mt-3 flex flex-wrap gap-2"
                >
                  <input
                    type="text"
                    value={topicInput}
                    onChange={(e) => setTopicInput(e.target.value)}
                    placeholder="Es: Come giocare l'apertura Italiana col Bianco..."
                    className="min-w-[240px] flex-1 rounded-xl border border-slate-700 bg-[#0f1419] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={generatingLesson || !topicInput.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {generatingLesson ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Genero...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        Crea Lezione
                      </>
                    )}
                  </button>
                </form>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {QUICK_TOPICS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleGenerateCustomLesson(t)}
                      disabled={generatingLesson}
                      className="rounded-full border border-slate-700 bg-[#0f1419] px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-emerald-500/50 hover:text-white"
                    >
                      + {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Selected Custom Lesson */}
              {selectedCustom && (
                <div className="rounded-2xl border border-sky-500/40 bg-[#151b22] p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-semibold text-sky-400">
                        Lezione AI • {selectedCustom.model || 'Gemini'}
                      </span>
                      <h3 className="text-lg font-bold text-white">{selectedCustom.title}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedCustom(null)}
                      className="text-xs text-slate-400 underline hover:text-white"
                    >
                      Chiudi
                    </button>
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed">{selectedCustom.overview}</p>
                  <div className="grid gap-3 md:grid-cols-2 text-xs">
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3">
                      <div className="mb-1.5 font-bold text-emerald-300">Regole d'oro</div>
                      <ul className="space-y-1 text-slate-200">
                        {selectedCustom.keyRules.map((r, i) => (
                          <li key={i}>• {r}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-3">
                      <div className="mb-1.5 font-bold text-red-300">Errori da evitare</div>
                      <ul className="space-y-1 text-slate-200">
                        {selectedCustom.commonMistakes.map((r, i) => (
                          <li key={i}>• {r}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  {selectedCustom.checklist?.length > 0 && (
                    <div className="rounded-xl border border-slate-700 bg-[#0f1419] p-3 text-xs">
                      <div className="mb-1 font-bold text-sky-300">Checklist prima di ogni mossa</div>
                      <ul className="space-y-1 text-slate-300">
                        {selectedCustom.checklist.map((c, i) => (
                          <li key={i}>☐ {c}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {selectedCustom.practiceTip && (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                      <strong>Esercizio pratico:</strong> {selectedCustom.practiceTip}
                    </div>
                  )}
                </div>
              )}

              {/* Built-in Interactive Lessons Grid */}
              <div>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
                  <BookOpen className="h-4 w-4 text-emerald-400" />
                  Percorso Guidato Interattivo
                </h3>
                {loadingLessons ? (
                  <div className="py-10 text-center text-sm text-slate-400">Caricamento lezioni...</div>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {lessons.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => openLesson(l)}
                        className="flex flex-col rounded-2xl border border-slate-800 bg-[#151b22] p-4 text-left transition hover:border-emerald-500/50 hover:bg-[#19212a]"
                      >
                        <div className="flex w-full items-center justify-between text-[11px]">
                          <span className="rounded bg-slate-800 px-2 py-0.5 font-semibold text-emerald-300">
                            {l.category} • {l.level}
                          </span>
                          {l.completed ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Fatta
                            </span>
                          ) : (
                            <span className="text-slate-500">{l.duration}</span>
                          )}
                        </div>
                        <h4 className="mt-2.5 text-base font-bold text-white">{l.title}</h4>
                        <p className="mt-1 text-xs leading-relaxed text-slate-400">{l.summary}</p>
                        <div className="mt-3 text-[11px] font-semibold text-emerald-400">
                          {l.steps.length} step interattivi →
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Saved Custom Gemini Lessons */}
              {customLessons.length > 0 && (
                <div>
                  <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
                    <Sparkles className="h-4 w-4 text-sky-400" />
                    Le tue Lezioni AI salvate ({customLessons.length})
                  </h3>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {customLessons.map((cl) => (
                      <button
                        key={cl.id}
                        type="button"
                        onClick={() => setSelectedCustom(cl)}
                        className="rounded-xl border border-slate-800 bg-[#151b22] p-3 text-left transition hover:border-sky-500/40"
                      >
                        <div className="truncate text-xs font-bold text-white">{cl.title}</div>
                        <div className="mt-0.5 truncate text-[11px] text-slate-400">{cl.topic}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* === SPARRING BOT === */}
      {subTab === 'sparring' && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,560px)_1fr]">
          <div className="mx-auto w-full max-w-[560px] space-y-2">
            <div className="flex items-center justify-between pl-10 text-xs">
              <span className="font-semibold text-slate-300">CoachBot-{botElo}</span>
              <MaterialBar fen={sparringFen} side={userColor === 'white' ? 'black' : 'white'} />
            </div>
            <div className="flex gap-2">
              {coachAssist && gameActive && (
                <EvalBar evaluation={liveEval} flipped={userColor === 'black'} className="self-stretch" />
              )}
              <div className="flex-1">
                <ChessBoard
                  fen={sparringFen}
                  flipped={userColor === 'black'}
                  interactive={gameActive && !botThinking}
                  theme={boardTheme}
                  lastMove={sparringLastMove}
                  arrows={hintArrow ? [hintArrow] : []}
                  onMove={handleSparringMove}
                />
              </div>
            </div>
            <div className="flex items-center justify-between pl-10 text-xs">
              <span className="font-semibold text-white">{username}</span>
              <MaterialBar fen={sparringFen} side={userColor} />
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#151b22] p-5">
            <div>
              <h3 className="text-lg font-bold text-white">Sparring vs CoachBot (Stockfish)</h3>
              <p className="text-xs text-slate-400">
                Allenati senza pressione del cronometro contro un bot calibrato dal livello principiante a intermedio.
              </p>
            </div>

            {!gameActive && (
              <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0f1419] p-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Forza del Bot: <span className="font-mono text-emerald-400">{botElo} Elo</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {BOT_ELOS.map((e) => (
                      <button
                        key={e}
                        type="button"
                        onClick={() => setBotElo(e)}
                        className={`rounded-lg px-2.5 py-1 font-mono text-xs font-bold transition ${
                          botElo === e
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {e}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Il tuo colore
                  </label>
                  <div className="flex gap-2">
                    {[
                      { id: 'white' as const, label: 'Bianco' },
                      { id: 'random' as const, label: 'Casuale' },
                      { id: 'black' as const, label: 'Nero' },
                    ].map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setColorChoice(c.id)}
                        className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                          colorChoice === c.id
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={coachAssist}
                    onChange={(e) => setCoachAssist(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-emerald-500"
                  />
                  Aiuto Coach attivo (barra valutazione, suggerimento, annulla mossa)
                </label>

                <button
                  type="button"
                  onClick={startSparring}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-500"
                >
                  <Play className="h-4 w-4" />
                  {sparringMoves.length > 0 ? 'Nuova partita' : 'Inizia partita'}
                </button>
              </div>
            )}

            {gameActive && (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0f1419] px-3.5 py-2.5 text-xs">
                  <span className="font-semibold text-white">
                    {botThinking ? 'CoachBot sta pensando...' : `Tocca a te (${userColor === 'white' ? 'Bianco' : 'Nero'})`}
                  </span>
                  <span className="font-mono text-emerald-400">Bot {botElo}</span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {coachAssist && (
                    <>
                      <button
                        type="button"
                        onClick={handleShowHint}
                        disabled={botThinking}
                        className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 disabled:opacity-40"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Suggerimento
                      </button>
                      <button
                        type="button"
                        onClick={handleUndoSparring}
                        disabled={botThinking || sparringMoves.length === 0}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                        Annulla mossa
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={handleResign}
                    className="inline-flex items-center gap-1 rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/25"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    Abbandona
                  </button>
                </div>
              </div>
            )}

            {gameOverText && (
              <div className="space-y-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
                <p className="text-sm font-bold text-white">{gameOverText}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleSaveAndReview}
                    disabled={savingSparring || sparringMoves.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {savingSparring ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    Salva e Analizza nel Game Review
                  </button>
                  <button
                    type="button"
                    onClick={startSparring}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Rivincita
                  </button>
                </div>
              </div>
            )}

            {/* Move list */}
            {sparringMoves.length > 0 && (
              <div className="max-h-[180px] overflow-y-auto rounded-xl border border-slate-800 bg-[#0f1419] p-3 font-mono text-xs text-slate-300">
                {sparringMoves.map((m, i) =>
                  i % 2 === 0 ? (
                    <span key={i} className="mr-1.5 inline-block">
                      <span className="text-slate-500">{i / 2 + 1}.</span> {formatSan(m, notationLang)}{' '}
                      {sparringMoves[i + 1] ? formatSan(sparringMoves[i + 1], notationLang) : ''}
                    </span>
                  ) : null
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
