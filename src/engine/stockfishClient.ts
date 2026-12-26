import { Chess } from 'chess.js';
import type { EngineEval, GameAnalysis, GamePhase, GameRecord, MoveAnalysis } from '../types/chess';
import {
  aggregateAccuracy,
  classifyMove,
  detectPhase,
  emptyCounts,
  estimateGameRating,
  evalToMoverWinPct,
  uciLineToSan,
  uciToSanSingle,
  winLossToAccuracy,
} from './accuracy';
import { detectTacticalTag } from './tacticsDetector';

interface PvLine {
  multipv: number;
  depth: number;
  cp: number;
  mate: number | null;
  pv: string[];
}

export class StockfishClient {
  private worker: Worker | null = null;
  private ready = false;
  private initPromise: Promise<void> | null = null;
  private messageQueue: Array<(line: string) => void> = [];
  private evalCache = new Map<string, EngineEval>();

  async init(): Promise<void> {
    if (this.ready && this.worker) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const cfgRes = await fetch('/stockfish/engine-config.json');
      if (!cfgRes.ok) {
        throw new Error('Impossibile trovare /stockfish/engine-config.json. Esegui npm run postinstall.');
      }
      const cfg = await cfgRes.json();
      const workerScript: string = cfg.workerScript;

      this.worker = new Worker(workerScript);
      this.worker.addEventListener('message', (event) => {
        const line = typeof event.data === 'string' ? event.data : String(event.data || '');
        for (const handler of [...this.messageQueue]) {
          handler(line);
        }
      });

      this.worker.addEventListener('error', (err) => {
        console.error('[StockfishWorker] Error:', err);
      });

      await this.sendAndWait('uci', (l) => l.includes('uciok'), 15000);
      this.send('setoption name Threads value 1');
      this.send('setoption name Hash value 32');
      await this.sendAndWait('isready', (l) => l.includes('readyok'), 15000);
      this.ready = true;
    })();

    try {
      await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  private send(cmd: string) {
    if (!this.worker) throw new Error('Stockfish worker non inizializzato');
    this.worker.postMessage(cmd);
  }

  private sendAndWait(cmd: string, matcher: (line: string) => boolean, timeoutMs = 30000): Promise<string[]> {
    return new Promise((resolve, reject) => {
      const lines: string[] = [];
      let timer: number | undefined;

      const handler = (line: string) => {
        lines.push(line);
        if (matcher(line)) {
          cleanup();
          resolve(lines);
        }
      };

      const cleanup = () => {
        if (timer !== undefined) window.clearTimeout(timer);
        this.messageQueue = this.messageQueue.filter((h) => h !== handler);
      };

      timer = window.setTimeout(() => {
        cleanup();
        reject(new Error(`Timeout Stockfish per comando: ${cmd}`));
      }, timeoutMs);

      this.messageQueue.push(handler);
      this.send(cmd);
    });
  }

  stop() {
    if (this.worker) {
      this.worker.postMessage('stop');
    }
  }

  terminate() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.ready = false;
    this.initPromise = null;
    this.messageQueue = [];
  }

  private async runMultiPvSearch(
    fen: string,
    depth: number,
    multiPv: number
  ): Promise<{ lines: string[]; pvMap: Map<number, PvLine>; turn: 'w' | 'b' }> {
    await this.init();
    const chess = new Chess(fen);
    const turn = chess.turn();
    const pvMap = new Map<number, PvLine>();

    this.send(`setoption name MultiPV value ${multiPv}`);
    this.send(`position fen ${fen}`);

    const lines = await new Promise<string[]>((resolve, reject) => {
      const collected: string[] = [];
      let timer: number | undefined;

      const handler = (line: string) => {
        if (line.startsWith('info ') && line.includes(' pv ')) {
          const depthMatch = line.match(/\bdepth\s+(\d+)/);
          const mpvMatch = line.match(/\bmultipv\s+(\d+)/);
          const scoreCpMatch = line.match(/\bscore\s+cp\s+(-?\d+)/);
          const scoreMateMatch = line.match(/\bscore\s+mate\s+(-?\d+)/);
          const pvMatch = line.match(/\bpv\s+(.+)$/);

          if (depthMatch && pvMatch && (scoreCpMatch || scoreMateMatch)) {
            const d = Number(depthMatch[1]);
            const mpv = mpvMatch ? Number(mpvMatch[1]) : 1;
            const prev = pvMap.get(mpv);
            if (!prev || d >= prev.depth) {
              const rawCp = scoreCpMatch ? Number(scoreCpMatch[1]) : 0;
              const rawMate = scoreMateMatch ? Number(scoreMateMatch[1]) : null;
              const cp =
                rawMate !== null
                  ? (rawMate > 0 ? 10000 : -10000) * (turn === 'w' ? 1 : -1)
                  : rawCp * (turn === 'w' ? 1 : -1);
              const mate = rawMate !== null ? rawMate * (turn === 'w' ? 1 : -1) : null;
              pvMap.set(mpv, {
                multipv: mpv,
                depth: d,
                cp,
                mate,
                pv: pvMatch[1].trim().split(/\s+/),
              });
            }
          }
        }

        collected.push(line);
        if (line.startsWith('bestmove')) {
          if (timer !== undefined) window.clearTimeout(timer);
          this.messageQueue = this.messageQueue.filter((h) => h !== handler);
          resolve(collected);
        }
      };

      timer = window.setTimeout(() => {
        this.messageQueue = this.messageQueue.filter((h) => h !== handler);
        reject(new Error(`Timeout valutazione posizione a depth ${depth}`));
      }, 45000);

      this.messageQueue.push(handler);
      this.send(`go depth ${depth}`);
    });

    return { lines, pvMap, turn };
  }

  async evaluatePosition(
    fen: string,
    depth = 13,
    multiPv = 2
  ): Promise<EngineEval> {
    const cacheKey = `${fen}|d${depth}|mpv${multiPv}`;
    const cached = this.evalCache.get(cacheKey);
    if (cached) return cached;

    const chess = new Chess(fen);
    if (chess.isCheckmate()) {
      const turn = chess.turn();
      const ev: EngineEval = {
        cp: turn === 'w' ? -10000 : 10000,
        mate: 0,
        bestMoveUci: '',
        bestMoveSan: '',
        pvUci: [],
        pvSan: '',
        secondBest: null,
        depth,
      };
      this.evalCache.set(cacheKey, ev);
      return ev;
    }
    if (chess.isDraw() || chess.isStalemate()) {
      const ev: EngineEval = {
        cp: 0,
        mate: null,
        bestMoveUci: '',
        bestMoveSan: '',
        pvUci: [],
        pvSan: '',
        secondBest: null,
        depth,
      };
      this.evalCache.set(cacheKey, ev);
      return ev;
    }

    const { lines, pvMap } = await this.runMultiPvSearch(fen, depth, multiPv);
    const bestLine = pvMap.get(1);
    const secondLine = pvMap.get(2);
    const bestMoveLine = lines.find((l) => l.startsWith('bestmove')) || '';
    const bmMatch = bestMoveLine.match(/^bestmove\s+(\S+)/);
    const bestMoveUci = bestLine?.pv[0] || (bmMatch && bmMatch[1] !== '(none)' ? bmMatch[1] : '');

    const result: EngineEval = {
      cp: bestLine ? bestLine.cp : 0,
      mate: bestLine ? bestLine.mate : null,
      bestMoveUci,
      bestMoveSan: bestMoveUci ? uciToSanSingle(fen, bestMoveUci) : '',
      pvUci: bestLine ? bestLine.pv.slice(0, 10) : bestMoveUci ? [bestMoveUci] : [],
      pvSan: bestLine ? uciLineToSan(fen, bestLine.pv, 8) : '',
      secondBest: secondLine
        ? {
            cp: secondLine.cp,
            mate: secondLine.mate,
            moveUci: secondLine.pv[0] || '',
          }
        : null,
      depth: bestLine ? bestLine.depth : depth,
    };

    if (this.evalCache.size > 2000) {
      this.evalCache.clear();
    }
    this.evalCache.set(cacheKey, result);
    return result;
  }

  /**
   * Adaptive bot move calibrated for human-like play from 400 to 1600 Elo.
   */
  async getBotMove(fen: string, targetElo: number): Promise<string> {
    const chess = new Chess(fen);
    const legalMoves = chess.moves({ verbose: true });
    if (legalMoves.length === 0) return '';
    if (legalMoves.length === 1) {
      const m = legalMoves[0];
      return `${m.from}${m.to}${m.promotion || ''}`;
    }

    const toUci = (m: { from: string; to: string; promotion?: string }) =>
      `${m.from}${m.to}${m.promotion || ''}`;

    // Determine depth and inaccuracy chance based on Elo
    let depth = 4;
    let multiPv = 4;
    let altChance = 0.0;
    let randomLegalChance = 0.0;

    if (targetElo <= 450) {
      depth = 2;
      multiPv = 5;
      altChance = 0.55;
      randomLegalChance = 0.25;
    } else if (targetElo <= 650) {
      depth = 2;
      multiPv = 4;
      altChance = 0.42;
      randomLegalChance = 0.14;
    } else if (targetElo <= 850) {
      depth = 3;
      multiPv = 4;
      altChance = 0.30;
      randomLegalChance = 0.06;
    } else if (targetElo <= 1050) {
      depth = 4;
      multiPv = 4;
      altChance = 0.20;
      randomLegalChance = 0.02;
    } else if (targetElo <= 1250) {
      depth = 5;
      multiPv = 3;
      altChance = 0.12;
      randomLegalChance = 0.0;
    } else if (targetElo <= 1450) {
      depth = 7;
      multiPv = 3;
      altChance = 0.06;
      randomLegalChance = 0.0;
    } else {
      depth = 9;
      multiPv = 2;
      altChance = 0.02;
      randomLegalChance = 0.0;
    }

    if (randomLegalChance > 0 && Math.random() < randomLegalChance) {
      const pick = legalMoves[Math.floor(Math.random() * legalMoves.length)];
      return toUci(pick);
    }

    const { lines, pvMap } = await this.runMultiPvSearch(fen, depth, multiPv);
    const candidates = Array.from(pvMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, v]) => v.pv[0])
      .filter(Boolean);

    if (candidates.length === 0) {
      const bm = lines.find((l) => l.startsWith('bestmove'))?.match(/^bestmove\s+(\S+)/);
      return bm && bm[1] !== '(none)' ? bm[1] : toUci(legalMoves[0]);
    }

    if (candidates.length > 1 && Math.random() < altChance) {
      const idx = 1 + Math.floor(Math.random() * (candidates.length - 1));
      return candidates[idx];
    }

    return candidates[0];
  }

  async analyzeGame(
    game: GameRecord,
    options: { depth?: number; signal?: AbortSignal } = {},
    onProgress?: (progress: { current: number; total: number; message: string }) => void
  ): Promise<GameAnalysis> {
    const depth = options.depth ?? 13;
    const signal = options.signal;

    await this.init();
    this.send('ucinewgame');
    await this.sendAndWait('isready', (l) => l.includes('readyok'), 15000);

    const chess = new Chess();
    chess.loadPgn(game.pgn);
    const history = chess.history({ verbose: true });

    const replay = new Chess();
    const fens: string[] = [replay.fen()];
    for (const h of history) {
      replay.move(h);
      fens.push(replay.fen());
    }

    const total = fens.length;
    const evals: EngineEval[] = [];

    for (let i = 0; i < total; i++) {
      if (signal?.aborted) {
        throw new Error('Analisi annullata');
      }
      onProgress?.({
        current: i + 1,
        total,
        message: i === 0 ? 'Valutazione posizione iniziale...' : `Analisi mossa ${Math.ceil(i / 2)} (${i}/${total - 1})`,
      });
      const ev = await this.evaluatePosition(fens[i], depth, 2);
      evals.push(ev);
    }

    const moves: MoveAnalysis[] = [];
    const whiteAccList: number[] = [];
    const blackAccList: number[] = [];
    const phaseAccRaw: {
      white: Record<GamePhase, number[]>;
      black: Record<GamePhase, number[]>;
    } = {
      white: { opening: [], middlegame: [], endgame: [] },
      black: { opening: [], middlegame: [], endgame: [] },
    };
    const counts = { white: emptyCounts(), black: emptyCounts() };

    for (let i = 0; i < history.length; i++) {
      const h = history[i];
      const ply = i + 1;
      const moveNumber = Math.floor(i / 2) + 1;
      const color = h.color;
      const isUser = (game.userColor === 'white' && color === 'w') || (game.userColor === 'black' && color === 'b');
      const uci = `${h.from}${h.to}${h.promotion || ''}`;
      const fenBefore = fens[i];
      const fenAfter = fens[i + 1];
      const evalBefore = evals[i];
      const evalAfter = evals[i + 1];

      const winPctBefore = evalToMoverWinPct(evalBefore, color);
      const winPctAfter = evalToMoverWinPct(evalAfter, color);
      const isBest =
        evalBefore.bestMoveUci && uci.toLowerCase() === evalBefore.bestMoveUci.toLowerCase();
      const winLoss = isBest ? 0 : Math.max(0, winPctBefore - winPctAfter);
      const accuracy = isBest ? 100 : winLossToAccuracy(winLoss);
      const phase = detectPhase(fenBefore, ply);

      const classification = classifyMove({
        ply,
        color,
        playedUci: uci,
        fenBefore,
        fenAfter,
        evalBefore,
        evalAfter,
        winPctBefore,
        winPctAfter,
        prevMoveClassification: i > 0 ? moves[i - 1].classification : undefined,
      });

      const tactic = detectTacticalTag({
        color,
        fenBefore,
        fenAfter,
        playedUci: uci,
        bestMoveUci: evalBefore.bestMoveUci,
        evalBefore,
        evalAfter,
        classification,
        winLoss,
        phase,
      });

      const sideKey = color === 'w' ? 'white' : 'black';
      counts[sideKey][classification] += 1;
      if (color === 'w') {
        whiteAccList.push(accuracy);
        phaseAccRaw.white[phase].push(accuracy);
      } else {
        blackAccList.push(accuracy);
        phaseAccRaw.black[phase].push(accuracy);
      }

      moves.push({
        ply,
        moveNumber,
        color,
        isUser,
        san: h.san,
        uci,
        from: h.from,
        to: h.to,
        promotion: h.promotion,
        fenBefore,
        fenAfter,
        evalBefore,
        evalAfter,
        winPctBefore: Math.round(winPctBefore * 10) / 10,
        winPctAfter: Math.round(winPctAfter * 10) / 10,
        winLoss: Math.round(winLoss * 10) / 10,
        accuracy: Math.round(accuracy * 10) / 10,
        classification,
        phase,
        clockSec: game.clocks && i < game.clocks.length ? game.clocks[i] : null,
        bestMoveUci: evalBefore.bestMoveUci,
        bestMoveSan: evalBefore.bestMoveSan || (evalBefore.bestMoveUci ? uciToSanSingle(fenBefore, evalBefore.bestMoveUci) : ''),
        pvSan: evalBefore.pvSan || '',
        tacticalTag: tactic.tag,
        tacticalDetail: tactic.detail,
      });
    }

    const avgOrNull = (arr: number[]) => (arr.length > 0 ? aggregateAccuracy(arr) : null);
    const whiteAccuracy = aggregateAccuracy(whiteAccList);
    const blackAccuracy = aggregateAccuracy(blackAccList);
    const baselineElo =
      Math.round(((game.white.rating || 0) + (game.black.rating || 0)) / 2) ||
      game.userRating ||
      600;

    return {
      gameId: game.id,
      gameUrl: game.url,
      pgn: game.pgn,
      date: game.date,
      timeClass: game.timeClass,
      openingName: game.openingName,
      eco: game.eco,
      userColor: game.userColor,
      userResult: game.userResult,
      userUsername: game.userColor === 'white' ? game.white.username : game.black.username,
      opponentUsername: game.opponentUsername,
      userRating: game.userRating,
      opponentRating: game.opponentRating,
      depth,
      engineLabel: 'Stockfish 18 WASM',
      estimatedElo: {
        white: estimateGameRating(whiteAccuracy, baselineElo),
        black: estimateGameRating(blackAccuracy, baselineElo),
      },
      startEval: evals[0],
      moves,
      whiteAccuracy,
      blackAccuracy,
      phaseAccuracy: {
        white: {
          opening: avgOrNull(phaseAccRaw.white.opening),
          middlegame: avgOrNull(phaseAccRaw.white.middlegame),
          endgame: avgOrNull(phaseAccRaw.white.endgame),
        },
        black: {
          opening: avgOrNull(phaseAccRaw.black.opening),
          middlegame: avgOrNull(phaseAccRaw.black.middlegame),
          endgame: avgOrNull(phaseAccRaw.black.endgame),
        },
      },
      counts,
      coachReview: null,
      puzzleStatuses: {},
      analyzedAt: new Date().toISOString(),
    };
  }
}

let sharedClient: StockfishClient | null = null;
export function getSharedStockfish(): StockfishClient {
  if (!sharedClient) {
    sharedClient = new StockfishClient();
  }
  return sharedClient;
}
