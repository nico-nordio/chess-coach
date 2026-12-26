import React, { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Lightbulb,
  Eye,
  CheckCircle2,
  XCircle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Puzzle,
  Flame,
  Trophy,
  Heart,
  Timer,
  Sparkles,
  Loader2,
  Play,
  RotateCcw,
  Download,
  Radar,
} from 'lucide-react';
import type { BoardTheme, NotationLang, PersonalPuzzle, TacticalPuzzle } from '../types/chess';
import { CLASSIFICATION_META, formatEvalLabel, uciLineToSan } from '../engine/accuracy';
import { TACTICAL_TAG_META } from '../engine/tacticsDetector';
import { formatSan, formatPvSan } from '../utils/notation';
import { playChessSound, soundForSan } from '../utils/sound';
import { ChessBoard, type BoardArrow } from './ChessBoard';

interface PuzzleStateStats {
  puzzleRating: number;
  solvedTacticalIds: string[];
  puzzleStreak: number;
  bestStreak: number;
  rushHighScore: number;
}

interface PuzzlesViewProps {
  puzzles: PersonalPuzzle[];
  boardTheme: BoardTheme;
  notationLang: NotationLang;
  onUpdateStatus: (gameId: string, ply: number, solved: boolean, attempted: boolean) => void;
  onOpenGameById: (gameId: string) => void;
  onGoToGames: () => void;
}

export const PuzzlesView: React.FC<PuzzlesViewProps> = ({
  puzzles,
  boardTheme,
  notationLang,
  onUpdateStatus,
  onOpenGameById,
  onGoToGames,
}) => {
  const [mode, setMode] = useState<'personal' | 'tactics' | 'rush'>('tactics');

  // Personal puzzles (Spaced Repetition)
  const [personalFilter, setPersonalFilter] = useState<'due' | 'unsolved' | 'solved' | 'all'>('due');
  const [pIdx, setPIdx] = useState(0);
  const [pHint, setPHint] = useState(0);
  const [pRevealed, setPRevealed] = useState(false);
  const [pFeedback, setPFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [pFenOverride, setPFenOverride] = useState<string | null>(null);

  // Tactical library & Lichess daily + CC0 pack
  const [dailyPuzzle, setDailyPuzzle] = useState<TacticalPuzzle | null>(null);
  const [library, setLibrary] = useState<TacticalPuzzle[]>([]);
  const [packCount, setPackCount] = useState(0);
  const [syncingPack, setSyncingPack] = useState(false);
  const [tacStats, setTacStats] = useState<PuzzleStateStats>({
    puzzleRating: 600,
    solvedTacticalIds: [],
    puzzleStreak: 0,
    bestStreak: 0,
    rushHighScore: 0,
  });
  const [themeFilter, setThemeFilter] = useState<string>('all');
  const [ratingBand, setRatingBand] = useState<'all' | 'easy' | 'mid' | 'hard'>('all');
  const [tacLoading, setTacLoading] = useState(true);
  const [activeTac, setActiveTac] = useState<TacticalPuzzle | null>(null);
  const [tacFen, setTacFen] = useState<string>('');
  const [tacStep, setTacStep] = useState(0);
  const [tacHint, setTacHint] = useState(0);
  const [tacSolved, setTacSolved] = useState(false);
  const [tacRevealed, setTacRevealed] = useState(false);
  const [tacLastMove, setTacLastMove] = useState<{ from: string; to: string } | null>(null);
  const [tacFeedback, setTacFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [coachExplain, setCoachExplain] = useState<string | null>(null);
  const [explaining, setExplaining] = useState(false);

  // Puzzle Rush
  const [rushActive, setRushActive] = useState(false);
  const [rushFinished, setRushFinished] = useState(false);
  const [rushTimeLeft, setRushTimeLeft] = useState(180);
  const [rushLives, setRushLives] = useState(3);
  const [rushScore, setRushScore] = useState(0);
  const [rushQueue, setRushQueue] = useState<TacticalPuzzle[]>([]);
  const [rushIdx, setRushIdx] = useState(0);
  const [rushFen, setRushFen] = useState('');
  const [rushStep, setRushStep] = useState(0);
  const [rushLastMove, setRushLastMove] = useState<{ from: string; to: string } | null>(null);
  const [rushFeedback, setRushFeedback] = useState<string | null>(null);

  const fetchLibrary = async (selectStarter = false) => {
    try {
      const res = await fetch('/api/puzzles/library');
      if (!res.ok) return;
      const data = await res.json();
      setDailyPuzzle(data.daily || null);
      const lib: TacticalPuzzle[] = Array.isArray(data.library) ? data.library : [];
      setLibrary(lib);
      setPackCount(data.packCount || 0);
      if (data.state) setTacStats(data.state);
      if (selectStarter) {
        const starter = data.daily || lib[0] || null;
        if (starter) loadTactical(starter);
      }
    } finally {
      setTacLoading(false);
    }
  };

  useEffect(() => {
    fetchLibrary(true);
  }, []);

  useEffect(() => {
    if (!rushActive) return;
    if (rushTimeLeft <= 0 || rushLives <= 0) {
      finishRush();
      return;
    }
    const timer = window.setTimeout(() => setRushTimeLeft((t) => t - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [rushActive, rushTimeLeft, rushLives]);

  const loadTactical = (pz: TacticalPuzzle) => {
    setActiveTac(pz);
    setTacFen(pz.fen);
    setTacStep(0);
    setTacHint(0);
    setTacSolved(false);
    setTacRevealed(false);
    setTacLastMove(pz.lastMove || null);
    setTacFeedback(null);
    setCoachExplain(null);
  };

  const handleSyncLichess = async () => {
    if (syncingPack) return;
    setSyncingPack(true);
    try {
      const res = await fetch('/api/puzzles/sync-lichess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetAdd: 250, maxRating: 1650 }),
      });
      if (res.ok) {
        await fetchLibrary(false);
      }
    } finally {
      setSyncingPack(false);
    }
  };

  const recordTactical = async (payload: { puzzleId?: string; puzzleRating?: number; solved?: boolean; rushScore?: number }) => {
    try {
      const res = await fetch('/api/puzzles/record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.state) setTacStats(data.state);
      }
    } catch {
      // ignore
    }
  };

  const filteredTacList = useMemo(() => {
    return library.filter((p) => {
      if (themeFilter !== 'all' && p.theme !== themeFilter) return false;
      if (ratingBand === 'easy' && p.rating > 800) return false;
      if (ratingBand === 'mid' && (p.rating <= 800 || p.rating > 1200)) return false;
      if (ratingBand === 'hard' && p.rating <= 1200) return false;
      return true;
    });
  }, [library, themeFilter, ratingBand]);

  const themes = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of library) map.set(p.theme, p.themeLabel);
    return Array.from(map.entries());
  }, [library]);

  const handleTacticalMove = (from: string, to: string, promotion?: string) => {
    if (!activeTac || tacSolved || tacRevealed) return false;
    const expected = activeTac.solutionUci[tacStep];
    if (!expected) return false;
    const uci = `${from}${to}${promotion || ''}`;
    try {
      const chess = new Chess(tacFen);
      const mv = chess.move({ from, to, promotion });
      if (!mv) return false;

      if (uci.toLowerCase() === expected.toLowerCase()) {
        const nextFen = chess.fen();
        setTacFen(nextFen);
        setTacLastMove({ from, to });
        const nextStep = tacStep + 1;

        if (nextStep >= activeTac.solutionUci.length) {
          playChessSound('correct');
          setTacSolved(true);
          setTacFeedback({ ok: true, text: `Perfetto! Puzzle risolto (${formatSan(mv.san, notationLang)}).` });
          recordTactical({ puzzleId: activeTac.id, puzzleRating: activeTac.rating, solved: true });
        } else {
          playChessSound(soundForSan(mv.san));
          setTacFeedback({ ok: true, text: `Ottimo! ${formatSan(mv.san, notationLang)} corretta, continua...` });
          const replyUci = activeTac.solutionUci[nextStep];
          window.setTimeout(() => {
            try {
              const rChess = new Chess(nextFen);
              const rm = rChess.move({
                from: replyUci.slice(0, 2),
                to: replyUci.slice(2, 4),
                promotion: replyUci.length > 4 ? replyUci[4] : undefined,
              });
              if (rm) {
                playChessSound(soundForSan(rm.san));
                setTacFen(rChess.fen());
                setTacLastMove({ from: rm.from, to: rm.to });
                setTacStep(nextStep + 1);
              }
            } catch {
              // ignore
            }
          }, 360);
        }
        return true;
      } else {
        playChessSound('wrong');
        setTacFeedback({ ok: false, text: `${formatSan(mv.san, notationLang)} non è la mossa giusta. Riprova!` });
        recordTactical({ puzzleId: activeTac.id, puzzleRating: activeTac.rating, solved: false });
        return false;
      }
    } catch {
      return false;
    }
  };

  const askCoachAboutPuzzle = async (params: {
    fen: string;
    solutionSan: string;
    theme: string;
    playedSan?: string;
  }) => {
    setExplaining(true);
    try {
      const res = await fetch('/api/coach/puzzle-explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json();
      setCoachExplain(data.explanation || 'Nessuna spiegazione disponibile.');
    } finally {
      setExplaining(false);
    }
  };

  // === PUZZLE RUSH (shuffled by ascending rating bands!) ===
  const shuffle = <T,>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const startRush = () => {
    const b1 = shuffle(library.filter((p) => p.rating <= 750));
    const b2 = shuffle(library.filter((p) => p.rating > 750 && p.rating <= 1050));
    const b3 = shuffle(library.filter((p) => p.rating > 1050 && p.rating <= 1350));
    const b4 = shuffle(library.filter((p) => p.rating > 1350));
    const queue = [...b1, ...b2, ...b3, ...b4];
    if (queue.length === 0) return;

    setRushQueue(queue);
    setRushIdx(0);
    setRushScore(0);
    setRushLives(3);
    setRushTimeLeft(180);
    setRushFinished(false);
    setRushActive(true);
    setRushFen(queue[0].fen);
    setRushStep(0);
    setRushLastMove(queue[0].lastMove || null);
    setRushFeedback(null);
  };

  const finishRush = () => {
    setRushActive(false);
    setRushFinished(true);
    playChessSound('gameEnd');
    recordTactical({ rushScore });
  };

  const activeRush = rushQueue[rushIdx] || null;
  const handleRushMove = (from: string, to: string, promotion?: string) => {
    if (!rushActive || !activeRush) return false;
    const expected = activeRush.solutionUci[rushStep];
    const uci = `${from}${to}${promotion || ''}`;
    try {
      const chess = new Chess(rushFen);
      const mv = chess.move({ from, to, promotion });
      if (!mv) return false;

      if (uci.toLowerCase() === expected.toLowerCase()) {
        const nextFen = chess.fen();
        setRushFen(nextFen);
        setRushLastMove({ from, to });
        const nextStep = rushStep + 1;

        if (nextStep >= activeRush.solutionUci.length) {
          playChessSound('correct');
          const newScore = rushScore + 1;
          setRushScore(newScore);
          setRushFeedback(`+1! ${formatSan(mv.san, notationLang)}`);
          const nextIdx = (rushIdx + 1) % rushQueue.length;
          window.setTimeout(() => {
            setRushIdx(nextIdx);
            const nextPz = rushQueue[nextIdx];
            setRushFen(nextPz.fen);
            setRushStep(0);
            setRushLastMove(nextPz.lastMove || null);
            setRushFeedback(null);
          }, 360);
        } else {
          playChessSound(soundForSan(mv.san));
          const replyUci = activeRush.solutionUci[nextStep];
          window.setTimeout(() => {
            try {
              const rChess = new Chess(nextFen);
              const rm = rChess.move({
                from: replyUci.slice(0, 2),
                to: replyUci.slice(2, 4),
                promotion: replyUci.length > 4 ? replyUci[4] : undefined,
              });
              if (rm) {
                setRushFen(rChess.fen());
                setRushLastMove({ from: rm.from, to: rm.to });
                setRushStep(nextStep + 1);
              }
            } catch {
              // ignore
            }
          }, 260);
        }
        return true;
      } else {
        playChessSound('wrong');
        const nextLives = rushLives - 1;
        setRushLives(nextLives);
        setRushFeedback(`Errore! (${formatSan(mv.san, notationLang)})`);
        if (nextLives <= 0) {
          window.setTimeout(() => {
            setRushActive(false);
            setRushFinished(true);
            recordTactical({ rushScore });
          }, 400);
        } else {
          const nextIdx = (rushIdx + 1) % rushQueue.length;
          window.setTimeout(() => {
            setRushIdx(nextIdx);
            const nextPz = rushQueue[nextIdx];
            setRushFen(nextPz.fen);
            setRushStep(0);
            setRushLastMove(nextPz.lastMove || null);
            setRushFeedback(null);
          }, 560);
        }
        return false;
      }
    } catch {
      return false;
    }
  };

  // === PERSONAL PUZZLES (Spaced Repetition) ===
  const dueCount = puzzles.filter((p) => p.isDue).length;
  const personalSolvedCount = puzzles.filter((p) => p.solved).length;
  const visiblePersonal = useMemo(() => {
    if (personalFilter === 'due') return puzzles.filter((p) => p.isDue);
    if (personalFilter === 'solved') return puzzles.filter((p) => p.solved);
    if (personalFilter === 'unsolved') return puzzles.filter((p) => !p.solved);
    return puzzles;
  }, [puzzles, personalFilter]);
  const safePIdx = visiblePersonal.length > 0 ? Math.min(pIdx, visiblePersonal.length - 1) : 0;
  const activePersonal = visiblePersonal[safePIdx] || null;

  const resetPersonalLocal = () => {
    setPHint(0);
    setPRevealed(false);
    setPFeedback(null);
    setPFenOverride(null);
    setCoachExplain(null);
  };

  const handlePersonalMove = (from: string, to: string, promotion?: string) => {
    if (!activePersonal) return false;
    try {
      const chess = new Chess(activePersonal.fenBefore);
      const mv = chess.move({ from, to, promotion });
      if (!mv) return false;
      const uci = `${from}${to}${promotion || ''}`;
      if (uci.toLowerCase() === activePersonal.bestMoveUci.toLowerCase()) {
        playChessSound('correct');
        setPFeedback({
          ok: true,
          text: `Perfetto! ${formatSan(mv.san, notationLang)} era la migliore (${formatEvalLabel(activePersonal.evalBefore)}). Ripasso aggiornato!`,
        });
        setPFenOverride(chess.fen());
        onUpdateStatus(activePersonal.gameId, activePersonal.ply, true, true);
        return true;
      } else {
        playChessSound('wrong');
        setPFeedback({
          ok: false,
          text:
            uci.toLowerCase() === activePersonal.playedUci.toLowerCase()
              ? `Hai rigiocato l'errore della partita (${formatSan(mv.san, notationLang)}). Riprova!`
              : `${formatSan(mv.san, notationLang)} non è la migliore. Riprova!`,
        });
        onUpdateStatus(activePersonal.gameId, activePersonal.ply, false, true);
        return false;
      }
    } catch {
      return false;
    }
  };

  const tacTurn = activeTac ? (new Chess(activeTac.fen).turn() === 'w' ? 'white' : 'black') : 'white';
  const rushTurn = activeRush ? (new Chess(activeRush.fen).turn() === 'w' ? 'white' : 'black') : 'white';

  const tacArrows: BoardArrow[] = [];
  const tacHighlights: Record<string, string> = {};
  if (activeTac && (tacHint >= 1 || tacRevealed) && activeTac.solutionUci[tacStep]) {
    tacHighlights[activeTac.solutionUci[tacStep].slice(0, 2)] = 'rgba(251, 191, 36, 0.55)';
  }
  if (activeTac && (tacHint >= 2 || tacRevealed) && activeTac.solutionUci[tacStep]) {
    tacArrows.push({
      from: activeTac.solutionUci[tacStep].slice(0, 2),
      to: activeTac.solutionUci[tacStep].slice(2, 4),
      color: 'rgba(16, 185, 129, 0.9)',
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#151b22] px-4 py-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'tactics' as const, label: `Tattica (${library.length})` },
            { id: 'rush' as const, label: 'Puzzle Rush (3 min)' },
            { id: 'personal' as const, label: `Ripasso errori (${dueCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                setCoachExplain(null);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === tab.id ? 'bg-emerald-600 text-white' : 'border border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="flex items-center gap-1 rounded-lg bg-[#0f1419] px-2.5 py-1 font-mono font-bold text-sky-300">
            <Trophy className="h-3.5 w-3.5" />
            Elo: {tacStats.puzzleRating}
          </span>
          <span className="flex items-center gap-1 rounded-lg bg-[#0f1419] px-2.5 py-1 font-mono font-bold text-amber-300">
            <Flame className="h-3.5 w-3.5" />
            Serie: {tacStats.puzzleStreak}
          </span>
          <span className="flex items-center gap-1 rounded-lg bg-[#0f1419] px-2.5 py-1 font-mono font-bold text-emerald-300">
            Rush: {tacStats.rushHighScore}
          </span>
        </div>
      </div>

      {/* === TACTICS & LICHESS PACK === */}
      {mode === 'tactics' && (
        <div className="space-y-4">
          {tacLoading ? (
            <div className="flex items-center justify-center rounded-2xl border border-slate-800 bg-[#151b22] py-16 text-slate-400">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
              Caricamento puzzle Lichess CC0...
            </div>
          ) : (
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,510px)_1fr]">
              <div className="mx-auto w-full max-w-[510px]">
                {activeTac && (
                  <ChessBoard
                    fen={tacFen}
                    flipped={tacTurn === 'black'}
                    interactive={!tacSolved && !tacRevealed}
                    theme={boardTheme}
                    lastMove={tacLastMove}
                    arrows={tacArrows}
                    highlightSquares={tacHighlights}
                    onMove={handleTacticalMove}
                  />
                )}
              </div>

              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#151b22] px-3.5 py-2.5 text-xs">
                  <span className="text-slate-300">
                    Libreria: <strong className="text-white">{library.length}</strong> puzzle ({packCount} Lichess CC0)
                  </span>
                  <button
                    type="button"
                    onClick={handleSyncLichess}
                    disabled={syncingPack}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-600 hover:text-white disabled:opacity-50"
                  >
                    {syncingPack ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                    {syncingPack ? 'Scarico...' : 'Scarica +250 Lichess'}
                  </button>
                </div>

                {dailyPuzzle && (
                  <button
                    type="button"
                    onClick={() => loadTactical(dailyPuzzle)}
                    className={`flex w-full items-center justify-between rounded-xl border p-3 text-left transition ${
                      activeTac?.id === dailyPuzzle.id ? 'border-amber-400/60 bg-amber-500/15' : 'border-slate-800 bg-[#151b22] hover:border-amber-500/40'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                        <Sparkles className="h-3.5 w-3.5" />
                        Puzzle del Giorno Lichess
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Tema: {dailyPuzzle.themeLabel} • Rating ~{dailyPuzzle.rating}
                      </div>
                    </div>
                    <span className="rounded-lg bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
                      Gioca
                    </span>
                  </button>
                )}

                {activeTac && (
                  <div className="space-y-3.5 rounded-2xl border border-slate-800 bg-[#151b22] p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                            {activeTac.themeLabel}
                          </span>
                          <span className="font-mono text-xs text-slate-400">~{activeTac.rating} Elo</span>
                          {tacStats.solvedTacticalIds.includes(activeTac.id) && (
                            <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                              Completato
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1.5 text-lg font-bold text-white">{activeTac.title}</h3>
                        <p className="text-xs text-slate-400">
                          Tocca al {tacTurn === 'white' ? 'Bianco' : 'Nero'} — trova la sequenza vincente!
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        <select
                          value={ratingBand}
                          onChange={(e) => {
                            const val = e.target.value as 'all' | 'easy' | 'mid' | 'hard';
                            setRatingBand(val);
                          }}
                          className="rounded-lg border border-slate-700 bg-[#0f1419] px-2 py-1 text-[11px] text-slate-200"
                        >
                          <option value="all">Tutti gli Elo</option>
                          <option value="easy">400–800</option>
                          <option value="mid">800–1200</option>
                          <option value="hard">1200–1650</option>
                        </select>
                        <select
                          value={themeFilter}
                          onChange={(e) => {
                            setThemeFilter(e.target.value);
                            const list = e.target.value === 'all' ? library : library.filter((p) => p.theme === e.target.value);
                            if (list[0]) loadTactical(list[0]);
                          }}
                          className="rounded-lg border border-slate-700 bg-[#0f1419] px-2 py-1 text-[11px] text-slate-200"
                        >
                          <option value="all">Tutti i temi</option>
                          {themes.map(([key, label]) => (
                            <option key={key} value={key}>{label}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {tacFeedback && (
                      <div className={`flex items-center gap-2 rounded-xl border p-3 text-xs ${tacFeedback.ok ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-red-500/40 bg-red-500/10 text-red-200'}`}>
                        {tacFeedback.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
                        {tacFeedback.text}
                      </div>
                    )}

                    {(tacHint >= 1 || tacRevealed) && (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                        <strong className="text-amber-300">Indizio:</strong> {activeTac.hint}
                        {tacRevealed && (
                          <div className="mt-1 font-mono text-white">
                            Soluzione: {formatPvSan(uciLineToSan(activeTac.fen, activeTac.solutionUci), notationLang)}
                          </div>
                        )}
                      </div>
                    )}

                    {coachExplain && (
                      <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-xs leading-relaxed text-sky-100">
                        <span className="font-bold text-sky-300">Coach Gemini: </span>
                        {coachExplain}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => setTacHint((h) => Math.min(h + 1, 2))} disabled={tacSolved || tacRevealed || tacHint >= 2} className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300 disabled:opacity-40">
                        <Lightbulb className="h-3.5 w-3.5" />
                        {tacHint === 0 ? 'Indizio' : 'Freccia'}
                      </button>
                      <button type="button" onClick={() => setTacRevealed(true)} disabled={tacSolved || tacRevealed} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 disabled:opacity-40">
                        <Eye className="h-3.5 w-3.5" />
                        Soluzione
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          askCoachAboutPuzzle({
                            fen: activeTac.fen,
                            solutionSan: formatPvSan(uciLineToSan(activeTac.fen, activeTac.solutionUci), notationLang),
                            theme: activeTac.themeLabel,
                          })
                        }
                        disabled={explaining}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-300 disabled:opacity-40"
                      >
                        {explaining ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                        Spiega col Coach
                      </button>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-800 pt-3">
                      <button
                        type="button"
                        onClick={() => {
                          const list = filteredTacList.length ? filteredTacList : library;
                          const i = list.findIndex((p) => p.id === activeTac.id);
                          const prev = list[(i - 1 + list.length) % list.length];
                          if (prev) loadTactical(prev);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                      >
                        <ChevronLeft className="h-4 w-4" />
                        Precedente
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const list = filteredTacList.length ? filteredTacList : library;
                          const i = list.findIndex((p) => p.id === activeTac.id);
                          const next = list[(i + 1) % list.length];
                          if (next) loadTactical(next);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        Prossimo puzzle
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* === PUZZLE RUSH === */}
      {mode === 'rush' && (
        <div className="rounded-2xl border border-slate-800 bg-[#151b22] p-5">
          {!rushActive && !rushFinished ? (
            <div className="mx-auto max-w-md py-10 text-center">
              <Flame className="mx-auto mb-3 h-12 w-12 text-amber-400" />
              <h3 className="text-2xl font-extrabold text-white">Puzzle Rush — 3 Minuti</h3>
              <p className="mt-2 text-sm text-slate-400">
                Pescati in ordine casuale crescente da <strong className="text-white">{library.length} puzzle</strong>! 3 minuti o 3 vite.
              </p>
              <p className="mt-3 font-mono text-sm text-emerald-400">
                Record attuale: <strong>{tacStats.rushHighScore}</strong>
              </p>
              <button
                type="button"
                onClick={startRush}
                disabled={library.length === 0}
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white shadow-lg hover:bg-emerald-500"
              >
                <Play className="h-4 w-4" />
                Inizia Puzzle Rush!
              </button>
            </div>
          ) : rushFinished ? (
            <div className="mx-auto max-w-md py-10 text-center">
              <Trophy className="mx-auto mb-3 h-12 w-12 text-amber-400" />
              <h3 className="text-2xl font-extrabold text-white">Run completata!</h3>
              <div className="mt-4 font-mono text-5xl font-extrabold text-emerald-400">{rushScore}</div>
              <p className="mt-1 text-sm text-slate-400">
                Puzzle risolti • Record: <strong className="text-white">{Math.max(tacStats.rushHighScore, rushScore)}</strong>
              </p>
              <button type="button" onClick={startRush} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-500">
                <RotateCcw className="h-4 w-4" />
                Riprova subito
              </button>
            </div>
          ) : (
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,500px)_1fr]">
              <div className="mx-auto w-full max-w-[500px]">
                {activeRush && (
                  <ChessBoard fen={rushFen} flipped={rushTurn === 'black'} interactive theme={boardTheme} lastMove={rushLastMove} onMove={handleRushMove} />
                )}
              </div>
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-xl border border-slate-800 bg-[#0f1419] p-3">
                    <div className="flex items-center justify-center gap-1 text-[11px] text-slate-400">
                      <Timer className="h-3.5 w-3.5 text-sky-400" /> Tempo
                    </div>
                    <div className="font-mono text-2xl font-extrabold text-white">
                      {Math.floor(rushTimeLeft / 60)}:{String(rushTimeLeft % 60).padStart(2, '0')}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-[#0f1419] p-3">
                    <div className="text-[11px] text-slate-400">Punteggio</div>
                    <div className="font-mono text-2xl font-extrabold text-emerald-400">{rushScore}</div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-[#0f1419] p-3">
                    <div className="text-[11px] text-slate-400">Vite</div>
                    <div className="mt-1 flex justify-center gap-1">
                      {[0, 1, 2].map((i) => (
                        <Heart key={i} className={`h-5 w-5 ${i < rushLives ? 'fill-red-500 text-red-500' : 'text-slate-700'}`} />
                      ))}
                    </div>
                  </div>
                </div>
                {activeRush && (
                  <div className="rounded-xl border border-slate-800 bg-[#0f1419] p-4">
                    <div className="text-xs text-slate-400">{activeRush.themeLabel} • ~{activeRush.rating} Elo</div>
                    <h4 className="mt-1 text-base font-bold text-white">Tocca al {rushTurn === 'white' ? 'Bianco' : 'Nero'}</h4>
                    {rushFeedback && (
                      <p className={`mt-2 text-sm font-bold ${rushFeedback.startsWith('+') ? 'text-emerald-400' : 'text-red-400'}`}>
                        {rushFeedback}
                      </p>
                    )}
                  </div>
                )}
                <button type="button" onClick={finishRush} className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white">
                  Termina run
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* === PERSONAL PUZZLES (Spaced Repetition) === */}
      {mode === 'personal' && (
        <>
          {puzzles.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-[#151b22] py-20 text-center">
              <Puzzle className="mb-3 h-10 w-10 text-emerald-400/70" />
              <h3 className="text-lg font-bold text-white">Nessun errore da ripassare ancora</h3>
              <p className="mt-1 max-w-md text-sm text-slate-400">
                Analizza una tua partita nella tab <strong className="text-white">Partite</strong>: ogni errore entra nel sistema di ripasso spaziato (1, 3, 7, 21 giorni)!
              </p>
              <button type="button" onClick={onGoToGames} className="mt-5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500">
                Vai alle Partite
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-400">
                  Da ripassare oggi: <strong className="font-mono text-amber-300">{dueCount}</strong> • Padroneggiati: <strong className="font-mono text-emerald-400">{personalSolvedCount}</strong> / {puzzles.length}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'due' as const, label: `Ripasso oggi (${dueCount})` },
                    { id: 'unsolved' as const, label: `Mai risolti (${puzzles.length - personalSolvedCount})` },
                    { id: 'solved' as const, label: `Risolti (${personalSolvedCount})` },
                    { id: 'all' as const, label: `Tutti (${puzzles.length})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setPersonalFilter(tab.id);
                        setPIdx(0);
                        resetPersonalLocal();
                      }}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        personalFilter === tab.id ? 'bg-emerald-600 text-white' : 'border border-slate-700 bg-slate-800 text-slate-300'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {!activePersonal ? (
                <div className="rounded-2xl border border-slate-800 bg-[#151b22] py-12 text-center text-sm text-emerald-300">
                  Ottimo lavoro! Nessun puzzle scaduto per il ripasso in questo filtro. 🎉
                </div>
              ) : (() => {
                const meta = CLASSIFICATION_META[activePersonal.classification];
                const tMeta = activePersonal.tacticalTag ? TACTICAL_TAG_META[activePersonal.tacticalTag] : null;
                const arrows: BoardArrow[] = [];
                const highlights: Record<string, string> = {};
                if ((pHint >= 1 || pRevealed) && activePersonal.bestMoveUci.length >= 4) {
                  highlights[activePersonal.bestMoveUci.slice(0, 2)] = 'rgba(251, 191, 36, 0.55)';
                }
                if ((pHint >= 2 || pRevealed) && activePersonal.bestMoveUci.length >= 4) {
                  arrows.push({
                    from: activePersonal.bestMoveUci.slice(0, 2),
                    to: activePersonal.bestMoveUci.slice(2, 4),
                    color: 'rgba(16, 185, 129, 0.9)',
                  });
                }

                return (
                  <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,510px)_1fr]">
                    <div className="mx-auto w-full max-w-[510px]">
                      <ChessBoard fen={pFenOverride || activePersonal.fenBefore} flipped={activePersonal.userColor === 'black'} interactive={!pFeedback?.ok && !pRevealed} theme={boardTheme} arrows={arrows} highlightSquares={highlights} onMove={handlePersonalMove} />
                    </div>
                    <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#151b22] p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs text-slate-300">
                              #{safePIdx + 1} / {visiblePersonal.length}
                            </span>
                            <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.bg} ${meta.text}`}>
                              {meta.label}
                            </span>
                            <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                              Box {activePersonal.box}/4
                            </span>
                          </div>
                          {tMeta && (
                            <div className={`mt-2 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${tMeta.bg}`}>
                              <Radar className="h-3 w-3" />
                              {tMeta.label}
                            </div>
                          )}
                          <h3 className="mt-2 text-lg font-bold text-white">Tocca al {activePersonal.color === 'w' ? 'Bianco' : 'Nero'}</h3>
                          <p className="text-xs text-slate-400">
                            vs {activePersonal.opponentUsername} • {activePersonal.openingName}
                          </p>
                        </div>
                        <button type="button" onClick={() => onOpenGameById(activePersonal.gameId)} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:text-white">
                          <ExternalLink className="h-3.5 w-3.5" />
                          Partita
                        </button>
                      </div>

                      <div className="rounded-xl border border-slate-800 bg-[#0f1419] p-3 text-xs text-slate-300">
                        In partita hai giocato{' '}
                        <span className="font-mono font-bold text-red-400">{formatSan(activePersonal.playedSan, notationLang)}</span>{' '}
                        (perdita <strong className="text-white">{Math.round(activePersonal.winLoss)}%</strong>).
                      </div>

                      {pFeedback && (
                        <div className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${pFeedback.ok ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-red-500/40 bg-red-500/10 text-red-200'}`}>
                          {pFeedback.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}
                          <div>{pFeedback.text}</div>
                        </div>
                      )}

                      {pRevealed && !pFeedback?.ok && (
                        <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-3 text-xs text-sky-200">
                          Soluzione: <strong className="font-mono text-white">{formatSan(activePersonal.bestMoveSan, notationLang)}</strong>
                          {activePersonal.pvSan && <p className="mt-1 font-mono text-[11px]">{formatPvSan(activePersonal.pvSan, notationLang)}</p>}
                        </div>
                      )}

                      {coachExplain && (
                        <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-xs leading-relaxed text-sky-100">
                          <span className="font-bold text-sky-300">Coach Gemini: </span>
                          {coachExplain}
                        </div>
                      )}

                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => setPHint((h) => Math.min(h + 1, 2))} disabled={pFeedback?.ok || pRevealed || pHint >= 2} className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300 disabled:opacity-40">
                          <Lightbulb className="h-3.5 w-3.5" />
                          {pHint === 0 ? 'Indizio' : 'Freccia'}
                        </button>
                        <button type="button" onClick={() => setPRevealed(true)} disabled={pFeedback?.ok || pRevealed} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 disabled:opacity-40">
                          <Eye className="h-3.5 w-3.5" />
                          Soluzione
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            askCoachAboutPuzzle({
                              fen: activePersonal.fenBefore,
                              solutionSan: formatPvSan(activePersonal.pvSan || activePersonal.bestMoveSan, notationLang),
                              theme: tMeta?.label || meta.label,
                              playedSan: formatSan(activePersonal.playedSan, notationLang),
                            })
                          }
                          disabled={explaining}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-300 disabled:opacity-40"
                        >
                          {explaining ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                          Spiega col Coach
                        </button>
                      </div>

                      <div className="flex items-center justify-between border-t border-slate-800 pt-3">
                        <button type="button" onClick={() => { setPIdx((safePIdx - 1 + visiblePersonal.length) % visiblePersonal.length); resetPersonalLocal(); }} className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200">
                          <ChevronLeft className="h-4 w-4" />
                          Precedente
                        </button>
                        <button type="button" onClick={() => { setPIdx((safePIdx + 1) % visiblePersonal.length); resetPersonalLocal(); }} className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white">
                          Successivo
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </>
      )}
    </div>
  );
};
