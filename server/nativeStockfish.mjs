import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import {
  aggregateAccuracy,
  classifyMove,
  detectPhase,
  detectTacticalTag,
  emptyCounts,
  estimateGameRating,
  evalToMoverWinPct,
  uciLineToSan,
  uciToSanSingle,
  winLossToAccuracy,
} from './analysisEngine.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const enginesDir = path.join(rootDir, 'engines');
const infoPath = path.join(enginesDir, 'engine-info.json');

const evalCache = new Map();

function findExeRecursive(dir) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = findExeRecursive(full);
      if (nested) return nested;
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.exe') && entry.name.toLowerCase().includes('stockfish')) {
      return full;
    }
  }
  return null;
}

export function getNativeEngineStatus() {
  const envPath = (process.env.STOCKFISH_PATH || '').trim();
  const threads = Math.max(2, Math.min(8, Math.floor((os.cpus()?.length || 4) / 2)));

  if (envPath && fs.existsSync(envPath)) {
    return { nativeAvailable: true, engineName: 'Stockfish Nativo', threads, exePath: envPath };
  }

  if (fs.existsSync(infoPath)) {
    try {
      const info = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
      if (info.exePath && fs.existsSync(info.exePath)) {
        return {
          nativeAvailable: true,
          engineName: info.name || `Stockfish ${String(info.version || '').replace(/^sf_/i, '')} Nativo`,
          threads,
          exePath: info.exePath,
        };
      }
    } catch {
      // fall through
    }
  }

  const found = findExeRecursive(enginesDir);
  if (found) {
    return { nativeAvailable: true, engineName: 'Stockfish Nativo', threads, exePath: found };
  }

  return { nativeAvailable: false, engineName: 'Stockfish 18 WASM', threads: 1, exePath: null };
}

class NativeUciSession {
  constructor(exePath, threads) {
    this.exePath = exePath;
    this.threads = threads;
    this.proc = null;
    this.rl = null;
    this.handlers = [];
  }

  async start() {
    this.proc = spawn(this.exePath, [], { stdio: ['pipe', 'pipe', 'ignore'] });
    this.rl = readline.createInterface({ input: this.proc.stdout });
    this.rl.on('line', (line) => {
      for (const h of [...this.handlers]) h(line);
    });
    await this.sendAndWait('uci', (l) => l.includes('uciok'));
    this.send(`setoption name Threads value ${this.threads}`);
    this.send('setoption name Hash value 128');
    await this.sendAndWait('isready', (l) => l.includes('readyok'));
  }

  send(cmd) {
    if (this.proc && !this.proc.killed) {
      this.proc.stdin.write(`${cmd}\n`);
    }
  }

  sendAndWait(cmd, matcher, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      const lines = [];
      let timer;
      const handler = (line) => {
        lines.push(line);
        if (matcher(line)) {
          clearTimeout(timer);
          this.handlers = this.handlers.filter((h) => h !== handler);
          resolve(lines);
        }
      };
      timer = setTimeout(() => {
        this.handlers = this.handlers.filter((h) => h !== handler);
        reject(new Error(`Timeout Stockfish nativo: ${cmd}`));
      }, timeoutMs);
      this.handlers.push(handler);
      this.send(cmd);
    });
  }

  async evaluate(fen, depth = 16, multiPv = 2) {
    const cacheKey = `nat|${fen}|d${depth}|mpv${multiPv}`;
    if (evalCache.has(cacheKey)) return evalCache.get(cacheKey);

    const chess = new Chess(fen);
    if (chess.isCheckmate()) {
      const turn = chess.turn();
      const ev = {
        cp: turn === 'w' ? -10000 : 10000,
        mate: 0,
        bestMoveUci: '',
        bestMoveSan: '',
        pvUci: [],
        pvSan: '',
        secondBest: null,
        depth,
      };
      evalCache.set(cacheKey, ev);
      return ev;
    }
    if (chess.isDraw() || chess.isStalemate()) {
      const ev = {
        cp: 0,
        mate: null,
        bestMoveUci: '',
        bestMoveSan: '',
        pvUci: [],
        pvSan: '',
        secondBest: null,
        depth,
      };
      evalCache.set(cacheKey, ev);
      return ev;
    }

    const turn = chess.turn();
    const pvMap = new Map();
    this.send(`setoption name MultiPV value ${multiPv}`);
    this.send(`position fen ${fen}`);

    const lines = await new Promise((resolve, reject) => {
      const collected = [];
      let timer;
      const handler = (line) => {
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
          clearTimeout(timer);
          this.handlers = this.handlers.filter((h) => h !== handler);
          resolve(collected);
        }
      };
      timer = setTimeout(() => {
        this.handlers = this.handlers.filter((h) => h !== handler);
        reject(new Error(`Timeout valutazione nativa depth ${depth}`));
      }, 60000);
      this.handlers.push(handler);
      this.send(`go depth ${depth}`);
    });

    const bestLine = pvMap.get(1);
    const secondLine = pvMap.get(2);
    const bmLine = lines.find((l) => l.startsWith('bestmove')) || '';
    const bmMatch = bmLine.match(/^bestmove\s+(\S+)/);
    const bestMoveUci = bestLine?.pv[0] || (bmMatch && bmMatch[1] !== '(none)' ? bmMatch[1] : '');

    const result = {
      cp: bestLine ? bestLine.cp : 0,
      mate: bestLine ? bestLine.mate : null,
      bestMoveUci,
      bestMoveSan: bestMoveUci ? uciToSanSingle(fen, bestMoveUci) : '',
      pvUci: bestLine ? bestLine.pv.slice(0, 10) : bestMoveUci ? [bestMoveUci] : [],
      pvSan: bestLine ? uciLineToSan(fen, bestLine.pv, 8) : '',
      secondBest: secondLine
        ? { cp: secondLine.cp, mate: secondLine.mate, moveUci: secondLine.pv[0] || '' }
        : null,
      depth: bestLine ? bestLine.depth : depth,
    };

    if (evalCache.size > 4000) evalCache.clear();
    evalCache.set(cacheKey, result);
    return result;
  }

  close() {
    try {
      this.send('quit');
    } catch {
      // ignore
    }
    try {
      this.rl?.close();
    } catch {
      // ignore
    }
    try {
      if (this.proc && !this.proc.killed) this.proc.kill();
    } catch {
      // ignore
    }
  }
}

export async function analyzeGameNative(game, { depth = 16, onProgress, isAborted } = {}) {
  const status = getNativeEngineStatus();
  if (!status.nativeAvailable || !status.exePath) {
    throw new Error('Stockfish nativo non trovato in engines/');
  }

  const chess = new Chess();
  chess.loadPgn(game.pgn);
  const history = chess.history({ verbose: true });

  const replay = new Chess();
  const fens = [replay.fen()];
  for (const h of history) {
    replay.move(h);
    fens.push(replay.fen());
  }

  const session = new NativeUciSession(status.exePath, status.threads);
  try {
    await session.start();
    session.send('ucinewgame');
    await session.sendAndWait('isready', (l) => l.includes('readyok'));

    const total = fens.length;
    const evals = [];
    for (let i = 0; i < total; i++) {
      if (isAborted?.()) throw new Error('Analisi annullata');
      onProgress?.({
        current: i + 1,
        total,
        message: i === 0 ? `Valutazione iniziale (${status.engineName})...` : `Mossa ${Math.ceil(i / 2)} (${i}/${total - 1})`,
      });
      const ev = await session.evaluate(fens[i], depth, 2);
      evals.push(ev);
    }

    const moves = [];
    const whiteAccList = [];
    const blackAccList = [];
    const phaseAccRaw = {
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

    const avgOrNull = (arr) => (arr.length > 0 ? aggregateAccuracy(arr) : null);
    const whiteAccuracy = aggregateAccuracy(whiteAccList);
    const blackAccuracy = aggregateAccuracy(blackAccList);
    const baselineElo =
      Math.round(((game.white?.rating || 0) + (game.black?.rating || 0)) / 2) ||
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
      engineLabel: `${status.engineName} (${status.threads}T)`,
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
  } finally {
    session.close();
  }
}
