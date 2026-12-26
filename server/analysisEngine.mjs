import { Chess } from 'chess.js';

const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const TAC_VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

export function emptyCounts() {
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

export function evalToWhiteWinPct(ev) {
  if (!ev) return 50;
  if (ev.mate !== null && ev.mate !== undefined) {
    if (ev.mate === 0) return (ev.cp || 0) >= 0 ? 100 : 0;
    return ev.mate > 0 ? 100 : 0;
  }
  const cp = Math.max(-2500, Math.min(2500, ev.cp || 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export function evalToMoverWinPct(ev, color) {
  const w = evalToWhiteWinPct(ev);
  return color === 'w' ? w : 100 - w;
}

export function winLossToAccuracy(winLoss) {
  const loss = Math.max(0, winLoss);
  const raw = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

export function aggregateAccuracy(accuracies) {
  if (!accuracies.length) return 0;
  const mean = accuracies.reduce((a, b) => a + b, 0) / accuracies.length;
  const clamped = accuracies.map((a) => Math.max(5, a));
  const harmonic = clamped.length / clamped.reduce((s, a) => s + 1 / a, 0);
  return Math.round(Math.max(0, Math.min(100, mean * 0.72 + harmonic * 0.28)) * 10) / 10;
}

export function estimateGameRating(accuracy, baselineElo) {
  const base = baselineElo > 0 ? baselineElo : 600;
  const acc = Math.max(0, Math.min(100, accuracy));
  const expectedAcc = Math.min(92, Math.max(42, 48 + (base - 200) * 0.022));
  const perf = base + (acc - expectedAcc) * 26;
  const rounded = Math.round(perf / 50) * 50;
  return Math.max(200, Math.min(2800, rounded));
}

export function materialBalance(fen) {
  const boardPart = (fen || '').split(' ')[0] || '';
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

export function detectPhase(fen, ply) {
  const { nonPawnTotal } = materialBalance(fen);
  if (ply <= 14 && nonPawnTotal >= 44) return 'opening';
  if (nonPawnTotal <= 26) return 'endgame';
  return 'middlegame';
}

export function uciLineToSan(fen, uciMoves, maxPlies = 8) {
  if (!uciMoves || !uciMoves.length) return '';
  try {
    const chess = new Chess(fen);
    const sanList = [];
    for (let i = 0; i < Math.min(uciMoves.length, maxPlies); i++) {
      const uci = uciMoves[i];
      if (!uci || uci.length < 4) break;
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      if (!move) break;
      sanList.push(move.san);
    }
    return sanList.join(' ');
  } catch {
    return uciMoves.slice(0, maxPlies).join(' ');
  }
}

export function uciToSanSingle(fen, uci) {
  return uciLineToSan(fen, [uci], 1) || uci;
}

export function classifyMove({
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
}) {
  const winLoss = Math.max(0, winPctBefore - winPctAfter);
  const isEngineBest =
    evalBefore.bestMoveUci && playedUci.toLowerCase() === evalBefore.bestMoveUci.toLowerCase();

  if (ply <= 10 && winLoss <= 2.5) {
    const { nonPawnTotal } = materialBalance(fenAfter);
    if (nonPawnTotal >= 54) {
      return isEngineBest && ply <= 6 ? 'book' : ply <= 8 ? 'book' : 'best';
    }
  }

  if (
    evalBefore.mate !== null &&
    ((color === 'w' && evalBefore.mate > 0) || (color === 'b' && evalBefore.mate < 0))
  ) {
    if (evalAfter.mate === null || (color === 'w' ? evalAfter.mate < 0 : evalAfter.mate > 0)) {
      return winLoss >= 12 ? 'blunder' : 'miss';
    }
  }

  if (
    evalAfter.mate !== null &&
    ((color === 'w' && evalAfter.mate < 0) || (color === 'b' && evalAfter.mate > 0)) &&
    (evalBefore.mate === null || (color === 'w' ? evalBefore.mate >= 0 : evalBefore.mate <= 0))
  ) {
    return 'blunder';
  }

  let secondBestGap = 0;
  if (evalBefore.secondBest) {
    const bestPct = evalToMoverWinPct(evalBefore, color);
    const secondPct = evalToMoverWinPct(evalBefore.secondBest, color);
    secondBestGap = Math.max(0, bestPct - secondPct);
  }

  if (isEngineBest && ply > 10 && winPctAfter >= 55) {
    const matBefore = materialBalance(fenBefore);
    const matAfter = materialBalance(fenAfter);
    const myBefore = color === 'w' ? matBefore.white : matBefore.black;
    const oppBefore = color === 'w' ? matBefore.black : matBefore.white;
    const myAfter = color === 'w' ? matAfter.white : matAfter.black;
    const oppAfter = color === 'w' ? matAfter.black : matAfter.white;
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

function tryUciMove(chess, uci) {
  if (!uci || uci.length < 4) return null;
  try {
    return chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
  } catch {
    return null;
  }
}

export function detectTacticalTag({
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
}) {
  if (!['inaccuracy', 'mistake', 'miss', 'blunder'].includes(classification)) {
    return { tag: null, detail: '' };
  }
  const oppColor = color === 'w' ? 'b' : 'w';

  if (
    evalBefore.mate !== null &&
    ((color === 'w' && evalBefore.mate > 0) || (color === 'b' && evalBefore.mate < 0)) &&
    (evalAfter.mate === null || (color === 'w' ? evalAfter.mate <= 0 : evalAfter.mate >= 0))
  ) {
    return { tag: 'missedMate', detail: 'Avevi uno scacco matto forzato!' };
  }

  if (
    evalAfter.mate !== null &&
    ((color === 'w' && evalAfter.mate < 0) || (color === 'b' && evalAfter.mate > 0)) &&
    (evalBefore.mate === null || (color === 'w' ? evalBefore.mate >= 0 : evalBefore.mate <= 0))
  ) {
    return { tag: 'allowedMate', detail: 'Questa mossa concede uno scacco matto forzato.' };
  }

  if (bestMoveUci && bestMoveUci.length >= 4 && bestMoveUci.toLowerCase() !== playedUci.toLowerCase()) {
    try {
      const cb = new Chess(fenBefore);
      const bestMv = tryUciMove(cb, bestMoveUci);
      if (bestMv && bestMv.captured) {
        const capVal = TAC_VAL[bestMv.captured] || 0;
        const atkVal = TAC_VAL[bestMv.piece] || 0;
        const defended = cb.isAttacked(bestMv.to, oppColor);
        if (capVal >= 3 && (!defended || capVal >= atkVal + 2)) {
          return {
            tag: 'missedFreePiece',
            detail: `Potevi catturare materiale gratis con ${bestMv.san}.`,
          };
        }
      }
    } catch {
      // ignore
    }
  }

  if (evalAfter.bestMoveUci && evalAfter.bestMoveUci.length >= 4) {
    try {
      const ca = new Chess(fenAfter);
      const playedChess = new Chess(fenBefore);
      const ourMv = tryUciMove(playedChess, playedUci);
      const oppMv = tryUciMove(ca, evalAfter.bestMoveUci);

      if (oppMv && oppMv.captured) {
        const lostVal = TAC_VAL[oppMv.captured] || 0;
        const oppAtkVal = TAC_VAL[oppMv.piece] || 0;
        const weDefend = ca.isAttacked(oppMv.to, color);

        if (ourMv?.captured && oppMv.to === ourMv.to && lostVal >= (TAC_VAL[ourMv.captured] || 0) + 2) {
          return { tag: 'badTrade', detail: 'Hai scambiato un pezzo di valore superiore per uno inferiore.' };
        }
        if (lostVal >= 3 && (!weDefend || lostVal >= oppAtkVal + 2)) {
          return { tag: 'hangingPiece', detail: `L'avversario può catturare materiale in ${oppMv.to} (${oppMv.san}).` };
        }
      }

      if (oppMv) {
        const movedTo = oppMv.to;
        const board = ca.board();
        let highTargets = 0;
        for (const row of board) {
          for (const sq of row) {
            if (!sq || sq.color !== color) continue;
            if (TAC_VAL[sq.type] < 3) continue;
            if (ca.isAttacked(sq.square, oppColor)) {
              const attackers = ca.moves({ square: movedTo, verbose: true });
              if (attackers.some((m) => m.to === sq.square) || (sq.type === 'k' && ca.inCheck())) {
                highTargets++;
              }
            }
          }
        }
        if (highTargets >= 2) {
          return { tag: 'forkOrTactic', detail: `La risposta ${oppMv.san} crea un doppio attacco.` };
        }
      }
    } catch {
      // ignore
    }
  }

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
