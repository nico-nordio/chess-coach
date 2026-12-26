import { Chess } from 'chess.js';
import type {
  ClassificationCounts,
  EngineEval,
  GamePhase,
  MoveClassification,
  PieceColor,
} from '../types/chess';

export const CLASSIFICATION_META: Record<
  MoveClassification,
  {
    label: string;
    symbol: string;
    color: string;
    bg: string;
    text: string;
  }
> = {
  brilliant: {
    label: 'Brillante',
    symbol: '!!',
    color: '#1baca6',
    bg: 'bg-teal-500/20 border-teal-400/40',
    text: 'text-teal-300',
  },
  great: {
    label: 'Grande mossa',
    symbol: '!',
    color: '#5c8bb0',
    bg: 'bg-sky-500/20 border-sky-400/40',
    text: 'text-sky-300',
  },
  best: {
    label: 'Migliore',
    symbol: '★',
    color: '#81b64c',
    bg: 'bg-emerald-500/20 border-emerald-400/40',
    text: 'text-emerald-300',
  },
  excellent: {
    label: 'Eccellente',
    symbol: '✓',
    color: '#96bc4b',
    bg: 'bg-lime-500/20 border-lime-400/40',
    text: 'text-lime-300',
  },
  good: {
    label: 'Buona',
    symbol: '•',
    color: '#8fa372',
    bg: 'bg-slate-500/20 border-slate-400/30',
    text: 'text-slate-300',
  },
  book: {
    label: 'Teoria',
    symbol: '📖',
    color: '#a88865',
    bg: 'bg-amber-700/25 border-amber-600/40',
    text: 'text-amber-300',
  },
  inaccuracy: {
    label: 'Imprecisione',
    symbol: '?!',
    color: '#f7c631',
    bg: 'bg-yellow-500/20 border-yellow-400/40',
    text: 'text-yellow-300',
  },
  mistake: {
    label: 'Errore',
    symbol: '?',
    color: '#e58f2a',
    bg: 'bg-orange-500/20 border-orange-400/40',
    text: 'text-orange-300',
  },
  miss: {
    label: 'Occasione persa',
    symbol: '×',
    color: '#ee6b5c',
    bg: 'bg-rose-500/20 border-rose-400/40',
    text: 'text-rose-300',
  },
  blunder: {
    label: 'Sbaglio grave',
    symbol: '??',
    color: '#ca3431',
    bg: 'bg-red-500/20 border-red-400/40',
    text: 'text-red-300',
  },
};

export function emptyCounts(): ClassificationCounts {
  return {
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

/** Convert White-perspective cp/mate into White win probability [0..100] */
export function evalToWhiteWinPct(ev: Pick<EngineEval, 'cp' | 'mate'>): number {
  if (ev.mate !== null && ev.mate !== undefined) {
    if (ev.mate === 0) return (ev.cp || 0) >= 0 ? 100 : 0;
    return ev.mate > 0 ? 100 : 0;
  }
  const cp = Math.max(-2500, Math.min(2500, ev.cp || 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/** Win probability from a given player's perspective [0..100] */
export function evalToMoverWinPct(ev: Pick<EngineEval, 'cp' | 'mate'>, color: PieceColor): number {
  const whitePct = evalToWhiteWinPct(ev);
  return color === 'w' ? whitePct : 100 - whitePct;
}

/** Move accuracy formula modeled after Lichess/Chess.com logistic curves */
export function winLossToAccuracy(winLoss: number): number {
  const loss = Math.max(0, winLoss);
  const raw = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

/** Aggregate per-move accuracies into a game accuracy [0..100] */
export function aggregateAccuracy(accuracies: number[]): number {
  if (accuracies.length === 0) return 0;
  const mean = accuracies.reduce((a, b) => a + b, 0) / accuracies.length;
  // Blend arithmetic and slight penalty for sharp drops (harmonic feel)
  const clamped = accuracies.map((a) => Math.max(5, a));
  const harmonic = clamped.length / clamped.reduce((s, a) => s + 1 / a, 0);
  return Math.round(Math.max(0, Math.min(100, mean * 0.72 + harmonic * 0.28)) * 10) / 10;
}

/**
 * Estimates a Chess.com-style Game Rating for a single game based on Stockfish accuracy %
 * and the player/opponent Elo baseline.
 */
export function estimateGameRating(accuracy: number, baselineElo: number): number {
  const base = baselineElo > 0 ? baselineElo : 600;
  const acc = Math.max(0, Math.min(100, accuracy));
  // Expected accuracy roughly grows with rating (e.g. 500 -> ~58%, 1000 -> ~70%, 1500 -> ~80%, 2000 -> ~88%)
  const expectedAcc = Math.min(92, Math.max(42, 48 + (base - 200) * 0.022));
  const perf = base + (acc - expectedAcc) * 26;
  const rounded = Math.round(perf / 50) * 50;
  return Math.max(200, Math.min(2800, rounded));
}

export function formatEvalLabel(ev: Pick<EngineEval, 'cp' | 'mate'> | null | undefined): string {
  if (!ev) return '0.0';
  if (ev.mate !== null && ev.mate !== undefined) {
    if (ev.mate === 0) return (ev.cp || 0) >= 0 ? '1-0' : '0-1';
    return ev.mate > 0 ? `M${ev.mate}` : `-M${Math.abs(ev.mate)}`;
  }
  const pawns = (ev.cp || 0) / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

const PIECE_VALUES: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function materialBalance(fen: string): { white: number; black: number; nonPawnTotal: number } {
  const boardPart = fen.split(' ')[0] || '';
  let white = 0;
  let black = 0;
  let nonPawnTotal = 0;
  for (const ch of boardPart) {
    const lower = ch.toLowerCase();
    if (!(lower in PIECE_VALUES)) continue;
    const v = PIECE_VALUES[lower];
    if (ch === ch.toUpperCase()) white += v;
    else black += v;
    if (lower !== 'p' && lower !== 'k') nonPawnTotal += v;
  }
  return { white, black, nonPawnTotal };
}

export function detectPhase(fen: string, ply: number): GamePhase {
  const { nonPawnTotal } = materialBalance(fen);
  if (ply <= 14 && nonPawnTotal >= 44) return 'opening';
  if (nonPawnTotal <= 26) return 'endgame';
  return 'middlegame';
}

export function uciLineToSan(fen: string, uciMoves: string[], maxPlies = 8): string {
  if (!uciMoves || uciMoves.length === 0) return '';
  try {
    const chess = new Chess(fen);
    const sanList: string[] = [];
    for (let i = 0; i < Math.min(uciMoves.length, maxPlies); i++) {
      const uci = uciMoves[i];
      if (!uci || uci.length < 4) break;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? uci[4] : undefined;
      const move = chess.move({ from, to, promotion });
      if (!move) break;
      sanList.push(move.san);
    }
    return sanList.join(' ');
  } catch {
    return uciMoves.slice(0, maxPlies).join(' ');
  }
}

export function uciToSanSingle(fen: string, uci: string): string {
  return uciLineToSan(fen, [uci], 1) || uci;
}

export function classifyMove(params: {
  ply: number;
  color: PieceColor;
  playedUci: string;
  fenBefore: string;
  fenAfter: string;
  evalBefore: EngineEval;
  evalAfter: EngineEval;
  winPctBefore: number;
  winPctAfter: number;
  prevMoveClassification?: MoveClassification;
}): MoveClassification {
  const {
    ply,
    color,
    playedUci,
    fenBefore,
    fenAfter,
    evalBefore,
    evalAfter,
    winPctBefore,
    winPctAfter,
    prevMoveClassification,
  } = params;

  const winLoss = Math.max(0, winPctBefore - winPctAfter);
  const isEngineBest =
    evalBefore.bestMoveUci &&
    playedUci.toLowerCase() === evalBefore.bestMoveUci.toLowerCase();

  // Check early opening book moves (solid moves in first 10 plies with tiny loss)
  if (ply <= 10 && winLoss <= 2.5) {
    const { nonPawnTotal } = materialBalance(fenAfter);
    if (nonPawnTotal >= 54) {
      return isEngineBest && ply <= 6 ? 'book' : ply <= 8 ? 'book' : 'best';
    }
  }

  // Check missed mate
  if (
    evalBefore.mate !== null &&
    ((color === 'w' && evalBefore.mate > 0) || (color === 'b' && evalBefore.mate < 0))
  ) {
    if (evalAfter.mate === null || (color === 'w' ? evalAfter.mate < 0 : evalAfter.mate > 0)) {
      if (winLoss >= 12) return 'blunder';
      return 'miss';
    }
  }

  // Check walking into mate
  if (
    evalAfter.mate !== null &&
    ((color === 'w' && evalAfter.mate < 0) || (color === 'b' && evalAfter.mate > 0)) &&
    (evalBefore.mate === null || (color === 'w' ? evalBefore.mate >= 0 : evalBefore.mate <= 0))
  ) {
    return 'blunder';
  }

  // Compute MultiPV gap if available
  let secondBestGap = 0;
  if (evalBefore.secondBest) {
    const bestPct = evalToMoverWinPct(evalBefore, color);
    const secondPct = evalToMoverWinPct(evalBefore.secondBest, color);
    secondBestGap = Math.max(0, bestPct - secondPct);
  }

  // Check sacrifice heuristic for Brilliant
  if (isEngineBest && ply > 10 && winPctAfter >= 55) {
    const matBefore = materialBalance(fenBefore);
    const matAfter = materialBalance(fenAfter);
    const myBefore = color === 'w' ? matBefore.white : matBefore.black;
    const oppBefore = color === 'w' ? matBefore.black : matBefore.white;
    const myAfter = color === 'w' ? matAfter.white : matAfter.black;
    const oppAfter = color === 'w' ? matAfter.black : matAfter.white;
    // Detect piece sacrifice (left a piece hanging or dropped material net vs PV capture)
    const netBefore = myBefore - oppBefore;
    const netAfter = myAfter - oppAfter;
    if (secondBestGap >= 15 && netAfter <= netBefore && netBefore <= 2) {
      return 'brilliant';
    }
    if (secondBestGap >= 18 && winPctBefore >= 25 && winPctAfter >= 45) {
      return 'great';
    }
  }

  if (isEngineBest || winLoss <= 0.8) return 'best';
  if (winLoss <= 2.8) return 'excellent';
  if (winLoss <= 6.2) return 'good';

  // Detect "Miss": opponent just blundered/mistook and we failed to capitalize
  if (
    prevMoveClassification &&
    ['blunder', 'mistake', 'miss'].includes(prevMoveClassification) &&
    winLoss >= 10 &&
    winPctBefore >= 60
  ) {
    return 'miss';
  }

  if (winLoss <= 11.5) return 'inaccuracy';
  if (winLoss <= 20) return 'mistake';
  return 'blunder';
}
