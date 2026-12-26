import { Chess, type Square } from 'chess.js';
import type {
  EngineEval,
  GamePhase,
  MoveClassification,
  PieceColor,
  TacticalTag,
} from '../types/chess';

export const TACTICAL_TAG_META: Record<TacticalTag, { label: string; color: string; bg: string }> = {
  hangingPiece: {
    label: 'Pezzo lasciato indifeso',
    color: '#ef4444',
    bg: 'bg-red-500/15 border-red-500/40 text-red-300',
  },
  missedFreePiece: {
    label: 'Cattura gratis mancata',
    color: '#f59e0b',
    bg: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
  },
  missedMate: {
    label: 'Scacco matto mancato',
    color: '#ec4899',
    bg: 'bg-pink-500/15 border-pink-500/40 text-pink-300',
  },
  allowedMate: {
    label: 'Scacco matto concesso',
    color: '#dc2626',
    bg: 'bg-red-600/20 border-red-500/50 text-red-200',
  },
  badTrade: {
    label: 'Scambio sfavorevole',
    color: '#f97316',
    bg: 'bg-orange-500/15 border-orange-500/40 text-orange-300',
  },
  forkOrTactic: {
    label: 'Tattica / Forchetta subita',
    color: '#a855f7',
    bg: 'bg-purple-500/15 border-purple-500/40 text-purple-300',
  },
  openingError: {
    label: 'Errore in apertura',
    color: '#38bdf8',
    bg: 'bg-sky-500/15 border-sky-500/40 text-sky-300',
  },
  endgameError: {
    label: 'Errore nel finale',
    color: '#eab308',
    bg: 'bg-yellow-500/15 border-yellow-500/40 text-yellow-300',
  },
};

const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

function parseUciMove(chess: Chess, uci: string) {
  if (!uci || uci.length < 4) return null;
  try {
    return chess.move({
      from: uci.slice(0, 2) as Square,
      to: uci.slice(2, 4) as Square,
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
  } catch {
    return null;
  }
}

export function detectTacticalTag(params: {
  color: PieceColor;
  fenBefore: string;
  fenAfter: string;
  playedUci: string;
  bestMoveUci: string;
  evalBefore: EngineEval;
  evalAfter: EngineEval;
  classification: MoveClassification;
  winLoss: number;
  phase: GamePhase;
}): { tag: TacticalTag | null; detail: string } {
  const {
    color,
    fenBefore,
    fenAfter,
    playedUci,
    bestMoveUci,
    evalBefore,
    evalAfter,
    classification,
    winLoss,
    phase,
  } = params;

  if (!['inaccuracy', 'mistake', 'miss', 'blunder'].includes(classification)) {
    return { tag: null, detail: '' };
  }

  const oppColor = color === 'w' ? 'b' : 'w';

  // 1. Missed forced mate
  if (
    evalBefore.mate !== null &&
    ((color === 'w' && evalBefore.mate > 0) || (color === 'b' && evalBefore.mate < 0)) &&
    (evalAfter.mate === null || (color === 'w' ? evalAfter.mate <= 0 : evalAfter.mate >= 0))
  ) {
    return { tag: 'missedMate', detail: 'Avevi uno scacco matto forzato!' };
  }

  // 2. Allowed forced mate
  if (
    evalAfter.mate !== null &&
    ((color === 'w' && evalAfter.mate < 0) || (color === 'b' && evalAfter.mate > 0)) &&
    (evalBefore.mate === null || (color === 'w' ? evalBefore.mate >= 0 : evalBefore.mate <= 0))
  ) {
    return { tag: 'allowedMate', detail: 'Questa mossa concede uno scacco matto forzato.' };
  }

  // 3. Missed free piece via bestMoveUci
  if (bestMoveUci && bestMoveUci.length >= 4 && bestMoveUci.toLowerCase() !== playedUci.toLowerCase()) {
    try {
      const cb = new Chess(fenBefore);
      const bestMv = parseUciMove(cb, bestMoveUci);
      if (bestMv && bestMv.captured) {
        const capVal = VAL[bestMv.captured] || 0;
        const atkVal = VAL[bestMv.piece] || 0;
        const defended = cb.isAttacked(bestMv.to as Square, oppColor);
        if (capVal >= 3 && (!defended || capVal >= atkVal + 2)) {
          return {
            tag: 'missedFreePiece',
            detail: `Potevi catturare un pezzo gratis o guadagnare materiale con ${bestMv.san}.`,
          };
        }
      }
    } catch {
      // ignore
    }
  }

  // 4. Check opponent's best reply after our move
  if (evalAfter.bestMoveUci && evalAfter.bestMoveUci.length >= 4) {
    try {
      const ca = new Chess(fenAfter);
      const playedChess = new Chess(fenBefore);
      const ourMv = parseUciMove(playedChess, playedUci);
      const oppMv = parseUciMove(ca, evalAfter.bestMoveUci);

      if (oppMv && oppMv.captured) {
        const lostVal = VAL[oppMv.captured] || 0;
        const oppAtkVal = VAL[oppMv.piece] || 0;
        const weDefend = ca.isAttacked(oppMv.to as Square, color);

        if (ourMv?.captured && oppMv.to === ourMv.to && lostVal >= (VAL[ourMv.captured] || 0) + 2) {
          return {
            tag: 'badTrade',
            detail: `Hai scambiato un pezzo di valore superiore per uno inferiore.`,
          };
        }

        if (lostVal >= 3 && (!weDefend || lostVal >= oppAtkVal + 2)) {
          return {
            tag: 'hangingPiece',
            detail: `L'avversario può catturare materiale in ${oppMv.to} (${oppMv.san}).`,
          };
        }
      }

      // Check fork / double attack by opponent's reply
      if (oppMv) {
        const movedTo = oppMv.to as Square;
        const board = ca.board();
        let highTargets = 0;
        for (const row of board) {
          for (const sq of row) {
            if (!sq || sq.color !== color) continue;
            if (VAL[sq.type] < 3) continue;
            if (ca.isAttacked(sq.square as Square, oppColor)) {
              // Rough check: is this piece attacked from movedTo?
              const attackers = ca.moves({ square: movedTo, verbose: true });
              if (attackers.some((m) => m.to === sq.square) || (sq.type === 'k' && ca.inCheck())) {
                highTargets++;
              }
            }
          }
        }
        if (highTargets >= 2) {
          return {
            tag: 'forkOrTactic',
            detail: `La risposta ${oppMv.san} crea un doppio attacco o una minaccia tattica.`,
          };
        }
      }
    } catch {
      // ignore
    }
  }

  // 5. Phase-based fallbacks
  if (phase === 'opening' && winLoss >= 8) {
    return { tag: 'openingError', detail: 'Imprecisione nella fase iniziale di sviluppo.' };
  }
  if (phase === 'endgame' && winLoss >= 8) {
    return { tag: 'endgameError', detail: 'Errore tecnico nel finale.' };
  }
  if (winLoss >= 18) {
    return { tag: 'forkOrTactic', detail: 'Svolta tattica a favore dell\'avversario.' };
  }

  return { tag: null, detail: '' };
}
