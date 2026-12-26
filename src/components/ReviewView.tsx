import React, { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import {
  SkipBack,
  ChevronLeft,
  ChevronRight,
  SkipForward,
  Play,
  Pause,
  RotateCcw,
  RefreshCw,
  ArrowLeft,
  Sparkles,
  Loader2,
  Target,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Download,
  Eye,
  EyeOff,
  GitBranch,
  Zap,
} from 'lucide-react';
import type {
  BoardTheme,
  EngineEval,
  GameAnalysis,
  MoveAnalysis,
  MoveClassification,
  NotationLang,
} from '../types/chess';
import { CLASSIFICATION_META, formatEvalLabel } from '../engine/accuracy';
import { formatSan } from '../utils/notation';
import { getSharedStockfish } from '../engine/stockfishClient';
import { playChessSound, soundForSan } from '../utils/sound';
import { buildAnnotatedPgn, downloadTextFile } from '../utils/pgnExport';
import { ChessBoard, type BoardArrow } from './ChessBoard';
import { EvalBar } from './EvalBar';
import { EvalGraph } from './EvalGraph';
import { CoachPanel } from './CoachPanel';
import { MaterialBar } from './MaterialBar';

interface ReviewViewProps {
  analysis: GameAnalysis | null;
  analyzing: boolean;
  analyzeProgress: { current: number; total: number; message: string } | null;
  generatingReview: boolean;
  generatingAllMoves: boolean;
  boardTheme: BoardTheme;
  notationLang: NotationLang;
  nativeEngineAvailable: boolean;
  showEngineArrows: boolean;
  onToggleArrows: (val: boolean) => void;
  onReanalyze: (depth: number) => void;
  onGenerateReview: () => void;
  onGenerateAllMoves: () => void;
  onAskMove: (move: MoveAnalysis, question?: string) => Promise<string>;
  onBackToGames: () => void;
}

const CLASSIFICATION_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

function formatClock(sec: number | null) {
  if (sec === null || sec === undefined || Number.isNaN(sec)) return '';
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const ReviewView: React.FC<ReviewViewProps> = ({
  analysis,
  analyzing,
  analyzeProgress,
  generatingReview,
  generatingAllMoves,
  boardTheme,
  notationLang,
  nativeEngineAvailable,
  showEngineArrows,
  onToggleArrows,
  onReanalyze,
  onGenerateReview,
  onGenerateAllMoves,
  onAskMove,
  onBackToGames,
}) => {
  const [currentPly, setCurrentPly] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [autoPlaying, setAutoPlaying] = useState(false);
  const [rightTab, setRightTab] = useState<'moves' | 'summary'>('moves');
  const [depth, setDepth] = useState(nativeEngineAvailable ? 16 : 13);

  const [exploreFen, setExploreFen] = useState<string | null>(null);
  const [exploreLastMove, setExploreLastMove] = useState<{ from: string; to: string } | null>(null);
  const [exploreEval, setExploreEval] = useState<EngineEval | null>(null);
  const [exploreLoading, setExploreLoading] = useState(false);
  const [showingBestMove, setShowingBestMove] = useState(false);

  const [retryMode, setRetryMode] = useState(false);
  const [retryFeedback, setRetryFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (analysis) {
      setCurrentPly(0);
      setFlipped(analysis.userColor === 'black');
      setAutoPlaying(false);
      setExploreFen(null);
      setExploreLastMove(null);
      setExploreEval(null);
      setShowingBestMove(false);
      setRetryMode(false);
      setRetryFeedback(null);
      setDepth(analysis.depth || (nativeEngineAvailable ? 16 : 13));
    }
  }, [analysis?.gameId]);

  const goToPly = (ply: number, playAudio = true) => {
    if (!analysis) return;
    const clamped = Math.max(0, Math.min(ply, analysis.moves.length));
    if (clamped !== currentPly && playAudio && clamped > 0) {
      playChessSound(soundForSan(analysis.moves[clamped - 1].san));
    }
    setCurrentPly(clamped);
    setExploreFen(null);
    setExploreLastMove(null);
    setExploreEval(null);
    setShowingBestMove(false);
    setRetryFeedback(null);
  };

  // Full keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!analysis) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToPly(currentPly + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToPly(currentPly - 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToPly(0, false);
      } else if (e.key === 'End') {
        e.preventDefault();
        goToPly(analysis.moves.length, false);
      } else if (e.key === ' ') {
        e.preventDefault();
        setAutoPlaying((v) => !v);
      } else if (e.key.toLowerCase() === 'f') {
        setFlipped((f) => !f);
      } else if (e.key.toLowerCase() === 'b') {
        setExploreFen(null);
        setShowingBestMove((v) => !v);
      } else if (e.key.toLowerCase() === 'a') {
        onToggleArrows(!showEngineArrows);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [analysis, currentPly, showEngineArrows]);

  useEffect(() => {
    if (!autoPlaying || !analysis) return;
    if (currentPly >= analysis.moves.length) {
      setAutoPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      goToPly(currentPly + 1);
    }, 950);
    return () => window.clearTimeout(timer);
  }, [autoPlaying, currentPly, analysis]);

  const startFen = useMemo(() => {
    if (!analysis) return new Chess().fen();
    return analysis.moves[0]?.fenBefore || new Chess().fen();
  }, [analysis]);

  const currentMove = analysis && currentPly > 0 ? analysis.moves[currentPly - 1] : null;
  const activeFen = exploreFen || (currentMove ? currentMove.fenAfter : startFen);
  const activeEval = exploreEval || (currentMove ? currentMove.evalAfter : analysis?.startEval || null);
  const activeLastMove = exploreFen
    ? exploreLastMove
    : currentMove
      ? { from: currentMove.from, to: currentMove.to }
      : null;

  const isNonBestMistake = Boolean(
    currentMove &&
      currentMove.bestMoveUci &&
      currentMove.bestMoveUci.length >= 4 &&
      currentMove.bestMoveUci.toLowerCase() !== currentMove.uci.toLowerCase() &&
      ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(currentMove.classification)
  );

  const pvChips = useMemo(() => {
    if (!currentMove || !currentMove.evalBefore?.pvUci?.length) return [];
    try {
      const chess = new Chess(currentMove.fenBefore);
      const chips: Array<{ san: string; from: string; to: string; fen: string }> = [];
      for (const uci of currentMove.evalBefore.pvUci.slice(0, 6)) {
        if (!uci || uci.length < 4) break;
        const mv = chess.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci[4] : undefined,
        });
        if (!mv) break;
        chips.push({ san: mv.san, from: mv.from, to: mv.to, fen: chess.fen() });
      }
      return chips;
    } catch {
      return [];
    }
  }, [currentMove]);

  const userMistakes = useMemo(() => {
    if (!analysis) return [];
    return analysis.moves.filter(
      (m) => m.isUser && ['blunder', 'mistake', 'miss'].includes(m.classification) && m.bestMoveUci
    );
  }, [analysis]);

  const displayFen =
    retryMode && currentMove && !retryFeedback?.ok
      ? currentMove.fenBefore
      : showingBestMove && currentMove && !exploreFen
        ? currentMove.fenBefore
        : activeFen;

  const arrows: BoardArrow[] = useMemo(() => {
    if (!showEngineArrows && !showingBestMove) return [];
    if (retryMode && !retryFeedback?.ok) return [];
    if (showingBestMove && currentMove && currentMove.bestMoveUci?.length >= 4 && !exploreFen) {
      return [
        {
          from: currentMove.bestMoveUci.slice(0, 2),
          to: currentMove.bestMoveUci.slice(2, 4),
          color: 'rgba(16, 185, 129, 0.92)',
        },
      ];
    }
    if (exploreFen && exploreEval?.bestMoveUci && exploreEval.bestMoveUci.length >= 4) {
      return [
        {
          from: exploreEval.bestMoveUci.slice(0, 2),
          to: exploreEval.bestMoveUci.slice(2, 4),
          color: 'rgba(56, 189, 248, 0.85)',
        },
      ];
    }
    if (currentMove?.evalAfter?.bestMoveUci && currentMove.evalAfter.bestMoveUci.length >= 4) {
      return [
        {
          from: currentMove.evalAfter.bestMoveUci.slice(0, 2),
          to: currentMove.evalAfter.bestMoveUci.slice(2, 4),
          color: 'rgba(129, 182, 76, 0.78)',
        },
      ];
    }
    if (!currentMove && analysis?.startEval?.bestMoveUci && analysis.startEval.bestMoveUci.length >= 4) {
      return [
        {
          from: analysis.startEval.bestMoveUci.slice(0, 2),
          to: analysis.startEval.bestMoveUci.slice(2, 4),
          color: 'rgba(129, 182, 76, 0.78)',
        },
      ];
    }
    return [];
  }, [showEngineArrows, showingBestMove, currentMove, exploreFen, exploreEval, retryMode, retryFeedback, analysis]);

  const badge =
    !exploreFen && !retryMode && !showingBestMove && currentMove
      ? { square: currentMove.to, classification: currentMove.classification }
      : null;

  const handleBoardMove = (from: string, to: string, promotion?: string) => {
    if (!analysis) return false;
    try {
      const chess = new Chess(displayFen);
      const move = chess.move({ from, to, promotion });
      if (!move) return false;
      const uci = `${from}${to}${promotion || ''}`;

      if (retryMode && currentMove) {
        if (uci.toLowerCase() === currentMove.bestMoveUci.toLowerCase()) {
          playChessSound('correct');
          setRetryFeedback({
            ok: true,
            text: `Ottimo! ${formatSan(move.san, notationLang)} era la mossa migliore di Stockfish.`,
          });
          setExploreFen(chess.fen());
          setExploreLastMove({ from, to });
          return true;
        } else {
          playChessSound('wrong');
          setRetryFeedback({
            ok: false,
            text: `${formatSan(move.san, notationLang)} non è la migliore. Prova un'altra mossa! (In partita: ${formatSan(currentMove.san, notationLang)}).`,
          });
          return false;
        }
      }

      playChessSound(soundForSan(move.san));
      const nextFen = chess.fen();
      setAutoPlaying(false);
      setShowingBestMove(false);
      setExploreFen(nextFen);
      setExploreLastMove({ from, to });
      setExploreLoading(true);
      getSharedStockfish()
        .evaluatePosition(nextFen, 12, 1)
        .then((ev) => setExploreEval(ev))
        .catch(() => {})
        .finally(() => setExploreLoading(false));
      return true;
    } catch {
      return false;
    }
  };

  const handleExportPgn = () => {
    if (!analysis) return;
    const pgn = buildAnnotatedPgn(analysis);
    const safeName = `${analysis.userUsername}-vs-${analysis.opponentUsername}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    downloadTextFile(`chess-coach-${safeName}.pgn`, pgn);
  };

  const jumpToNextMistake = () => {
    if (userMistakes.length === 0) return;
    const next = userMistakes.find((m) => m.ply > currentPly) || userMistakes[0];
    goToPly(next.ply);
  };

  const moveRows = useMemo(() => {
    if (!analysis) return [];
    const rows: Array<{ moveNumber: number; white?: MoveAnalysis; black?: MoveAnalysis }> = [];
    for (const m of analysis.moves) {
      let row = rows[rows.length - 1];
      if (!row || row.moveNumber !== m.moveNumber) {
        row = { moveNumber: m.moveNumber };
        rows.push(row);
      }
      if (m.color === 'w') row.white = m;
      else row.black = m;
    }
    return rows;
  }, [analysis]);

  if (!analysis) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-[#151b22] py-20 text-center">
        <Sparkles className="mb-3 h-9 w-9 text-emerald-400/70" />
        <h3 className="text-lg font-bold text-white">Nessuna partita selezionata</h3>
        <p className="mt-1 max-w-md text-sm text-slate-400">
          Vai nella tab <span className="font-semibold text-white">Partite</span> e clicca su{' '}
          <span className="font-semibold text-emerald-400">Analizza</span> su una partita di
          Chess.com per avviare il Game Review con {nativeEngineAvailable ? 'Stockfish 19 Nativo' : 'Stockfish WASM'} + Gemini.
        </p>
        <button
          type="button"
          onClick={onBackToGames}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500"
        >
          <ArrowLeft className="h-4 w-4" />
          Vai alle Partite
        </button>
      </div>
    );
  }

  const whiteName =
    analysis.userColor === 'white' ? analysis.userUsername : analysis.opponentUsername;
  const blackName =
    analysis.userColor === 'black' ? analysis.userUsername : analysis.opponentUsername;
  const whiteRating =
    analysis.userColor === 'white' ? analysis.userRating : analysis.opponentRating;
  const blackRating =
    analysis.userColor === 'black' ? analysis.userRating : analysis.opponentRating;
  const userEstElo =
    analysis.estimatedElo?.[analysis.userColor] ?? null;

  const topPlayer = flipped
    ? { name: whiteName, rating: whiteRating, acc: analysis.whiteAccuracy, est: analysis.estimatedElo?.white, side: 'white' as const }
    : { name: blackName, rating: blackRating, acc: analysis.blackAccuracy, est: analysis.estimatedElo?.black, side: 'black' as const };
  const bottomPlayer = flipped
    ? { name: blackName, rating: blackRating, acc: analysis.blackAccuracy, est: analysis.estimatedElo?.black, side: 'black' as const }
    : { name: whiteName, rating: whiteRating, acc: analysis.whiteAccuracy, est: analysis.estimatedElo?.white, side: 'white' as const };

  return (
    <div className="space-y-4">
      {/* Top breadcrumb & quick actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToGames}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Partite
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-white">
                {whiteName} vs {blackName}
              </h2>
              {userEstElo && (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                  <Zap className="h-2.5 w-2.5" />
                  Game Rating: {userEstElo}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              {analysis.openingName} • <span className="uppercase">{analysis.timeClass}</span> •{' '}
              Depth {analysis.depth} {analysis.engineLabel ? `• ${analysis.engineLabel}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {userMistakes.length > 0 && (
            <button
              type="button"
              onClick={jumpToNextMistake}
              className="inline-flex items-center gap-1.5 rounded-lg border border-orange-500/40 bg-orange-500/15 px-3 py-1.5 text-xs font-semibold text-orange-300 transition hover:bg-orange-500/25"
            >
              <Target className="h-3.5 w-3.5" />
              Prossimo errore ({userMistakes.length})
            </button>
          )}
          <button
            type="button"
            onClick={handleExportPgn}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5 text-sky-400" />
            Esporta PGN
          </button>
          <select
            value={depth}
            onChange={(e) => setDepth(Number(e.target.value))}
            disabled={analyzing}
            className="rounded-lg border border-slate-700 bg-[#151b22] px-2 py-1.5 text-xs text-slate-200"
          >
            {nativeEngineAvailable ? (
              <>
                <option value={14}>Veloce (d14)</option>
                <option value={16}>Standard (d16)</option>
                <option value={18}>Profonda (d18)</option>
                <option value={20}>Massima (d20)</option>
              </>
            ) : (
              <>
                <option value={11}>Veloce (d11)</option>
                <option value={13}>Standard (d13)</option>
                <option value={15}>Profonda (d15)</option>
              </>
            )}
          </select>
          <button
            type="button"
            onClick={() => onReanalyze(depth)}
            disabled={analyzing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
          >
            {analyzing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Rianalizza
          </button>
          {analysis.gameUrl && (
            <a
              href={analysis.gameUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
              title="Apri partita su Chess.com"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>

      {analyzing && analyzeProgress && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-300">
          <div className="mb-1 flex justify-between font-semibold">
            <span className="flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {analyzeProgress.message}
            </span>
            <span className="font-mono">
              {Math.round((analyzeProgress.current / Math.max(analyzeProgress.total, 1)) * 100)}%
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-emerald-500 transition-all"
              style={{
                width: `${(analyzeProgress.current / Math.max(analyzeProgress.total, 1)) * 100}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Main workspace */}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,580px)_1fr]">
        {/* Left column */}
        <div className="mx-auto w-full max-w-[580px] space-y-2.5">
          {/* Top player + MaterialBar */}
          <div className="flex items-center justify-between gap-2 pl-10 pr-1 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={`h-3 w-3 shrink-0 rounded-sm border ${
                  topPlayer.side === 'white' ? 'border-slate-400 bg-white' : 'border-slate-500 bg-[#1a1f24]'
                }`}
              />
              <span className="truncate font-semibold text-white">{topPlayer.name}</span>
              {topPlayer.rating > 0 && (
                <span className="font-mono text-slate-400">({topPlayer.rating})</span>
              )}
              <MaterialBar fen={displayFen} side={topPlayer.side} />
            </div>
            <span className="shrink-0 rounded-md bg-slate-800 px-2 py-0.5 font-mono font-bold text-emerald-300">
              {Math.round(topPlayer.acc)}%
            </span>
          </div>

          <div className="flex gap-2">
            <EvalBar evaluation={activeEval} flipped={flipped} className="self-stretch" />
            <div className="flex-1">
              <ChessBoard
                fen={displayFen}
                flipped={flipped}
                interactive={!analyzing}
                theme={boardTheme}
                lastMove={retryMode && !retryFeedback?.ok ? null : showingBestMove ? null : activeLastMove}
                arrows={arrows}
                badge={badge}
                onMove={handleBoardMove}
              />
            </div>
          </div>

          {/* Bottom player + MaterialBar */}
          <div className="flex items-center justify-between gap-2 pl-10 pr-1 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={`h-3 w-3 shrink-0 rounded-sm border ${
                  bottomPlayer.side === 'white' ? 'border-slate-400 bg-white' : 'border-slate-500 bg-[#1a1f24]'
                }`}
              />
              <span className="truncate font-semibold text-white">{bottomPlayer.name}</span>
              {bottomPlayer.rating > 0 && (
                <span className="font-mono text-slate-400">({bottomPlayer.rating})</span>
              )}
              <MaterialBar fen={displayFen} side={bottomPlayer.side} />
            </div>
            <span className="shrink-0 rounded-md bg-slate-800 px-2 py-0.5 font-mono font-bold text-emerald-300">
              {Math.round(bottomPlayer.acc)}%
            </span>
          </div>

          {showingBestMove && currentMove && !exploreFen && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <div className="flex items-center justify-between gap-2">
                <span>
                  Miglior mossa prima di{' '}
                  <span className="font-mono text-red-300">{formatSan(currentMove.san, notationLang)}</span>:{' '}
                  <strong className="font-mono text-emerald-300">
                    {formatSan(currentMove.bestMoveSan, notationLang)}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setShowingBestMove(false)}
                  className="font-semibold underline hover:text-white"
                >
                  Chiudi
                </button>
              </div>
              {pvChips.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  <GitBranch className="mr-1 h-3 w-3 text-emerald-400" />
                  {pvChips.map((chip, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setExploreFen(chip.fen);
                        setExploreLastMove({ from: chip.from, to: chip.to });
                        playChessSound(soundForSan(chip.san));
                      }}
                      className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[11px] text-emerald-200 transition hover:bg-emerald-600 hover:text-white"
                    >
                      {formatSan(chip.san, notationLang)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {exploreFen && !retryMode && (
            <div className="flex items-center justify-between rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
              <span>
                Modalità variante{' '}
                {exploreLoading ? '(valutazione...)' : exploreEval ? `(${formatEvalLabel(exploreEval)})` : ''}
              </span>
              <button
                type="button"
                onClick={() => {
                  setExploreFen(null);
                  setExploreLastMove(null);
                  setExploreEval(null);
                }}
                className="font-semibold text-sky-300 underline hover:text-white"
              >
                Torna alla partita
              </button>
            </div>
          )}

          {retryMode && currentMove && (
            <div
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                retryFeedback?.ok
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : retryFeedback
                    ? 'border-red-500/40 bg-red-500/10 text-red-200'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
              }`}
            >
              <span className="flex items-center gap-1.5">
                {retryFeedback?.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : retryFeedback ? (
                  <XCircle className="h-4 w-4 shrink-0" />
                ) : (
                  <Target className="h-4 w-4 shrink-0" />
                )}
                {retryFeedback
                  ? retryFeedback.text
                  : `Trova una mossa migliore di ${formatSan(currentMove.san, notationLang)}!`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setRetryMode(false);
                  setRetryFeedback(null);
                  setExploreFen(null);
                }}
                className="shrink-0 font-semibold underline"
              >
                Esci
              </button>
            </div>
          )}

          {/* Playback controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#151b22] px-3 py-2">
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => goToPly(0, false)} className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white" title="Inizio (Home)">
                <SkipBack className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => goToPly(currentPly - 1)} className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white" title="Indietro (←)">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => setAutoPlaying((v) => !v)} className="rounded-lg bg-emerald-600/20 p-2 text-emerald-300 hover:bg-emerald-600 hover:text-white" title="Play/Pausa (Spazio)">
                {autoPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
              <button type="button" onClick={() => goToPly(currentPly + 1)} className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white" title="Avanti (→)">
                <ChevronRight className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => goToPly(analysis.moves.length, false)} className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white" title="Fine (End)">
                <SkipForward className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {isNonBestMistake && !retryMode && (
                <button
                  type="button"
                  onClick={() => {
                    setExploreFen(null);
                    setShowingBestMove((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    showingBestMove ? 'bg-emerald-600 text-white' : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                  }`}
                  title="Mostra miglior mossa (B)"
                >
                  <GitBranch className="h-3.5 w-3.5" />
                  Miglior mossa
                </button>
              )}
              {currentMove &&
                currentMove.isUser &&
                ['blunder', 'mistake', 'miss', 'inaccuracy'].includes(currentMove.classification) &&
                currentMove.bestMoveUci &&
                !retryMode && (
                  <button
                    type="button"
                    onClick={() => {
                      setRetryMode(true);
                      setRetryFeedback(null);
                      setShowingBestMove(false);
                      setExploreFen(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/30"
                  >
                    <Target className="h-3.5 w-3.5" />
                    Riprova
                  </button>
                )}
              <button
                type="button"
                onClick={() => onToggleArrows(!showEngineArrows)}
                className={`rounded-lg border p-2 transition ${
                  showEngineArrows ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' : 'border-slate-700 bg-slate-800 text-slate-400'
                }`}
                title="Mostra/nascondi frecce (A)"
              >
                {showEngineArrows ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="rounded-lg border border-slate-700 bg-slate-800 p-2 text-slate-300 hover:text-white"
                title="Ruota scacchiera (F)"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>

          <p className="text-center text-[10px] text-slate-500">
            Shortcut: <span className="font-mono">←/→</span> mosse • <span className="font-mono">Spazio</span> play • <span className="font-mono">F</span> ruota • <span className="font-mono">B</span> miglior mossa • <span className="font-mono">A</span> frecce • Tasto destro: disegna frecce
          </p>
        </div>

        {/* Right column */}
        <div className="space-y-3.5">
          <CoachPanel
            analysis={analysis}
            currentMove={currentMove}
            currentPly={currentPly}
            notationLang={notationLang}
            generatingReview={generatingReview}
            generatingAllMoves={generatingAllMoves}
            onGenerateReview={onGenerateReview}
            onGenerateAllMoves={onGenerateAllMoves}
            onAskMove={onAskMove}
          />

          <EvalGraph
            startEval={analysis.startEval}
            moves={analysis.moves}
            currentPly={currentPly}
            onSelectPly={goToPly}
          />

          <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#151b22]">
            <div className="flex border-b border-slate-800">
              <button
                type="button"
                onClick={() => setRightTab('moves')}
                className={`flex-1 py-2.5 text-xs font-semibold transition ${
                  rightTab === 'moves' ? 'border-b-2 border-emerald-500 bg-[#1a222b] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Mosse ({analysis.moves.length})
              </button>
              <button
                type="button"
                onClick={() => setRightTab('summary')}
                className={`flex-1 py-2.5 text-xs font-semibold transition ${
                  rightTab === 'summary' ? 'border-b-2 border-emerald-500 bg-[#1a222b] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Riepilogo &amp; Game Rating
              </button>
            </div>

            {rightTab === 'moves' ? (
              <div className="max-h-[340px] overflow-y-auto p-2">
                <table className="w-full text-xs">
                  <tbody>
                    {moveRows.map((row) => (
                      <tr key={row.moveNumber} className="border-b border-slate-800/50 last:border-0">
                        <td className="w-8 py-1 pl-2 font-mono text-slate-500">{row.moveNumber}.</td>
                        {[row.white, row.black].map((m, idx) => {
                          if (!m) return <td key={idx} className="w-[46%] py-1" />;
                          const isCurrent = currentPly === m.ply;
                          const meta = CLASSIFICATION_META[m.classification];
                          const showDot = ['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'].includes(m.classification);
                          const hasNote = Boolean(analysis.coachReview?.moveComments?.[String(m.ply)]);
                          return (
                            <td key={m.ply} className="w-[46%] px-1 py-0.5">
                              <button
                                type="button"
                                onClick={() => goToPly(m.ply)}
                                className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-left transition ${
                                  isCurrent ? 'bg-emerald-600/30 text-white ring-1 ring-emerald-500/60' : 'text-slate-200 hover:bg-slate-800/80'
                                }`}
                              >
                                <span className="flex items-center gap-1.5 font-semibold">
                                  {showDot && (
                                    <span
                                      className="inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-extrabold text-white"
                                      style={{ backgroundColor: meta.color }}
                                      title={meta.label}
                                    >
                                      {meta.symbol}
                                    </span>
                                  )}
                                  {formatSan(m.san, notationLang)}
                                  {hasNote && <span className="h-1.5 w-1.5 rounded-full bg-teal-400" />}
                                </span>
                                <span className="flex items-center gap-2 font-mono text-[10px] text-slate-400">
                                  <span>{formatEvalLabel(m.evalAfter)}</span>
                                  {m.clockSec !== null && <span className="text-slate-500">{formatClock(m.clockSec)}</span>}
                                </span>
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="space-y-4 p-4">
                <div className="grid grid-cols-2 gap-3 text-center">
                  <div className="rounded-xl border border-slate-800 bg-[#0f1419] p-3">
                    <div className="text-xs text-slate-400">{whiteName} (Bianco)</div>
                    <div className="mt-1 font-mono text-2xl font-extrabold text-white">
                      {Math.round(analysis.whiteAccuracy)}%
                    </div>
                    {analysis.estimatedElo?.white && (
                      <div className="mt-1 inline-block rounded bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                        Elo stimato: {analysis.estimatedElo.white}
                      </div>
                    )}
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-[#0f1419] p-3">
                    <div className="text-xs text-slate-400">{blackName} (Nero)</div>
                    <div className="mt-1 font-mono text-2xl font-extrabold text-white">
                      {Math.round(analysis.blackAccuracy)}%
                    </div>
                    {analysis.estimatedElo?.black && (
                      <div className="mt-1 inline-block rounded bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                        Elo stimato: {analysis.estimatedElo.black}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Precisione per fase
                  </h4>
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    {(['opening', 'middlegame', 'endgame'] as const).map((phase) => {
                      const label =
                        phase === 'opening' ? 'Apertura' : phase === 'middlegame' ? 'Mediogioco' : 'Finale';
                      const wAcc = analysis.phaseAccuracy.white[phase];
                      const bAcc = analysis.phaseAccuracy.black[phase];
                      return (
                        <div key={phase} className="rounded-lg border border-slate-800 bg-[#0f1419] p-2">
                          <div className="text-[11px] text-slate-400">{label}</div>
                          <div className="mt-1 flex justify-center gap-2 font-mono font-bold">
                            <span className="text-white">{wAcc != null ? `${Math.round(wAcc)}%` : '—'}</span>
                            <span className="text-slate-600">/</span>
                            <span className="text-slate-300">{bAcc != null ? `${Math.round(bAcc)}%` : '—'}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Classificazione mosse (Bianco / Nero)
                  </h4>
                  {CLASSIFICATION_ORDER.map((cls) => {
                    const meta = CLASSIFICATION_META[cls];
                    const wCount = analysis.counts.white[cls];
                    const bCount = analysis.counts.black[cls];
                    if (wCount === 0 && bCount === 0) return null;
                    return (
                      <div key={cls} className="flex items-center justify-between rounded-md bg-[#0f1419] px-3 py-1.5 text-xs">
                        <span className="w-10 text-left font-mono font-bold text-white">{wCount}</span>
                        <span className="flex items-center gap-2 font-medium text-slate-300">
                          <span
                            className="inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-extrabold text-white"
                            style={{ backgroundColor: meta.color }}
                          >
                            {meta.symbol === '📖' ? 'B' : meta.symbol}
                          </span>
                          {meta.label}
                        </span>
                        <span className="w-10 text-right font-mono font-bold text-slate-300">{bCount}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
