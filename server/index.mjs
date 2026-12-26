import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchPlayerProfile, fetchRecentGames, parseCustomPgnGame } from './chesscom.mjs';
import {
  getAllAnalyses,
  getAnalysis,
  saveAnalysis,
  patchAnalysis,
  getProfileState,
  updateProfileState,
  getCustomGames,
  addCustomGame,
} from './storage.mjs';
import { CURATED_PUZZLES, fetchLichessDailyPuzzle, loadLichessPack, syncLichessPuzzlePack } from './puzzlesData.mjs';
import { getNativeEngineStatus, analyzeGameNative } from './nativeStockfish.mjs';
import { INTERACTIVE_LESSONS } from './lessonsData.mjs';
import {
  hasGeminiKey,
  testGeminiConnection,
  generateGameCoachReview,
  generateFullGameMoveComments,
  explainSingleMove,
  explainPuzzleSolution,
  generateCustomLesson,
  generateInsightsPlan,
} from './gemini.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

const app = express();
const PORT = Number(process.env.PORT || 3001);
const DEFAULT_USERNAME = process.env.DEFAULT_USERNAME || 'Belugaexe';

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Config endpoint (never exposes API key!)
app.get('/api/config', (_req, res) => {
  res.json({
    defaultUsername: DEFAULT_USERNAME,
    hasGeminiKey: hasGeminiKey(),
  });
});

// Persistent profile state (puzzle rating, streak, rush high score, saved insights plan, lessons)
app.get('/api/state', (_req, res) => {
  res.json(getProfileState());
});

// Gemini Coach health check
app.get('/api/coach/health', async (req, res) => {
  const force = req.query.force === '1';
  const status = await testGeminiConnection(force);
  res.json(status);
});

// Player profile + stats from Chess.com
app.get('/api/player/:username', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const profile = await fetchPlayerProfile(req.params.username, force);
    res.json(profile);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

// Native Stockfish engine status
app.get('/api/engine/status', (_req, res) => {
  res.json(getNativeEngineStatus());
});

// Native Stockfish SSE analysis stream (5-10x faster than WASM)
app.post('/api/engine/analyze-stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let closed = false;
  res.on('close', () => {
    if (!res.writableEnded) closed = true;
  });

  const sendEvent = (obj) => {
    if (!closed) res.write(`data: ${JSON.stringify(obj)}\n\n`);
  };

  try {
    const { game, depth = 16 } = req.body || {};
    if (!game || !game.pgn) {
      sendEvent({ type: 'error', message: 'Partita o PGN mancante' });
      return res.end();
    }
    const analysis = await analyzeGameNative(game, {
      depth: Math.max(10, Math.min(22, Number(depth) || 16)),
      isAborted: () => closed,
      onProgress: (p) => sendEvent({ type: 'progress', ...p }),
    });
    const saved = saveAnalysis(game.id, analysis);
    sendEvent({ type: 'done', analysis: saved });
  } catch (err) {
    sendEvent({ type: 'error', message: err.message });
  } finally {
    if (!closed) res.end();
  }
});

// Recent games (Chess.com + custom imported PGN / sparring games) enriched with stored analysis
app.get('/api/games/:username', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const maxGames = Math.min(Number(req.query.limit || 150), 250);
    const maxArchives = Math.min(Number(req.query.archives || 6), 12);
    const chessComGames = await fetchRecentGames(req.params.username, {
      forceRefresh: force,
      maxGames,
      maxArchives,
    });
    const customGames = getCustomGames();
    const combined = [...customGames, ...chessComGames];
    const analyses = getAllAnalyses();

    const enriched = combined.map((g) => {
      const a = analyses[g.id];
      if (!a) return { ...g, analyzed: false, analysisSummary: null };
      return {
        ...g,
        analyzed: true,
        analysisSummary: {
          depth: a.depth,
          whiteAccuracy: a.whiteAccuracy,
          blackAccuracy: a.blackAccuracy,
          userAccuracy: g.userColor === 'white' ? a.whiteAccuracy : a.blackAccuracy,
          estimatedElo: a.estimatedElo || null,
          engineLabel: a.engineLabel || null,
          counts: a.counts,
          hasCoachReview: Boolean(a.coachReview && a.coachReview.source === 'gemini'),
          analyzedAt: a.analyzedAt || a.updatedAt,
        },
      };
    });

    res.json({ username: req.params.username, count: enriched.length, games: enriched });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

// Import custom PGN or save local sparring game
app.post('/api/games/import-pgn', (req, res) => {
  try {
    const record = parseCustomPgnGame(req.body || {});
    addCustomGame(record);
    res.json({ ok: true, game: record });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

// All stored analyses (for Insights & Puzzles)
app.get('/api/analyses', (_req, res) => {
  const all = getAllAnalyses();
  res.json({ analyses: Object.values(all) });
});

app.get('/api/analyses/:gameId', (req, res) => {
  const analysis = getAnalysis(req.params.gameId);
  if (!analysis) {
    return res.status(404).json({ error: 'Analisi non trovata' });
  }
  res.json(analysis);
});

app.post('/api/analyses/:gameId', (req, res) => {
  try {
    const saved = saveAnalysis(req.params.gameId, req.body);
    res.json(saved);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Persist a single move explanation into stored coachReview
app.patch('/api/analyses/:gameId/comment/:ply', (req, res) => {
  const { gameId, ply } = req.params;
  const { comment } = req.body || {};
  if (typeof comment !== 'string' || !comment.trim()) {
    return res.status(400).json({ error: 'Commento mancante' });
  }
  const updated = patchAnalysis(gameId, (existing) => {
    const review = existing.coachReview || {
      source: 'gemini',
      generatedAt: new Date().toISOString(),
      summary: '',
      strengths: [],
      improvements: [],
      moveComments: {},
    };
    return {
      ...existing,
      coachReview: {
        ...review,
        moveComments: {
          ...(review.moveComments || {}),
          [String(ply)]: comment.trim(),
        },
      },
    };
  });
  if (!updated) {
    return res.status(404).json({ error: 'Analisi non trovata' });
  }
  res.json({ ok: true, coachReview: updated.coachReview });
});

// Personal puzzle status with Spaced Repetition scheduling (Leitner boxes 0..4)
app.patch('/api/puzzles/:gameId/:ply', (req, res) => {
  const { gameId, ply } = req.params;
  const { solved, attempted } = req.body || {};
  const INTERVAL_DAYS = [1, 3, 7, 21];
  const updated = patchAnalysis(gameId, (existing) => {
    const statuses = { ...(existing.puzzleStatuses || {}) };
    const prev = statuses[String(ply)] || { box: 0, streak: 0 };
    let box = prev.box || 0;
    let streak = prev.streak || 0;
    let nextReviewAt = prev.nextReviewAt || null;

    if (typeof solved === 'boolean') {
      if (solved) {
        box = Math.min(4, box + 1);
        streak += 1;
        const days = INTERVAL_DAYS[Math.max(0, Math.min(box - 1, INTERVAL_DAYS.length - 1))];
        nextReviewAt = new Date(Date.now() + days * 86400000).toISOString();
      } else {
        box = 0;
        streak = 0;
        nextReviewAt = new Date().toISOString();
      }
    }

    statuses[String(ply)] = {
      ...prev,
      ...(typeof solved === 'boolean' ? { solved } : {}),
      ...(typeof attempted === 'boolean' ? { attempted } : {}),
      box,
      streak,
      nextReviewAt,
      updatedAt: new Date().toISOString(),
    };
    return { ...existing, puzzleStatuses: statuses };
  });
  if (!updated) {
    return res.status(404).json({ error: 'Analisi non trovata per questo puzzle' });
  }
  res.json({ ok: true, puzzleStatuses: updated.puzzleStatuses });
});

// Curated tactical library + Lichess CC0 pack + Lichess Daily Puzzle
app.get('/api/puzzles/library', async (_req, res) => {
  const daily = await fetchLichessDailyPuzzle();
  const pack = loadLichessPack();
  const state = getProfileState();
  res.json({
    daily,
    library: [...CURATED_PUZZLES, ...pack],
    curatedCount: CURATED_PUZZLES.length,
    packCount: pack.length,
    state: {
      puzzleRating: state.puzzleRating,
      solvedTacticalIds: state.solvedTacticalIds,
      puzzleStreak: state.puzzleStreak,
      bestStreak: state.bestStreak,
      rushHighScore: state.rushHighScore,
    },
  });
});

// Download / expand real Lichess CC0 puzzle pack (400-1650 Elo)
app.post('/api/puzzles/sync-lichess', async (req, res) => {
  try {
    const targetAdd = Math.min(Number(req.body?.targetAdd || 350), 800);
    const maxRating = Math.min(Number(req.body?.maxRating || 1650), 2200);
    const result = await syncLichessPuzzlePack({ targetAdd, maxRating });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update tactical puzzle Elo, streak, solved list, or rush high score
app.post('/api/puzzles/record', (req, res) => {
  const { puzzleId, puzzleRating = 800, solved, rushScore } = req.body || {};
  const updated = updateProfileState((state) => {
    const next = { ...state };
    if (typeof rushScore === 'number' && rushScore > next.rushHighScore) {
      next.rushHighScore = rushScore;
    }
    if (typeof solved === 'boolean' && puzzleId) {
      const k = 24;
      const expected = 1 / (1 + Math.pow(10, (puzzleRating - next.puzzleRating) / 400));
      const actual = solved ? 1 : 0;
      const delta = Math.round(k * (actual - expected));
      next.puzzleRating = Math.max(300, Math.min(2800, next.puzzleRating + delta));

      if (solved) {
        if (!next.solvedTacticalIds.includes(puzzleId)) {
          next.solvedTacticalIds = [...next.solvedTacticalIds, puzzleId];
        }
        next.puzzleStreak = (next.puzzleStreak || 0) + 1;
        if (next.puzzleStreak > (next.bestStreak || 0)) {
          next.bestStreak = next.puzzleStreak;
        }
      } else {
        next.puzzleStreak = 0;
      }
    }
    return next;
  });

  res.json({
    ok: true,
    state: {
      puzzleRating: updated.puzzleRating,
      solvedTacticalIds: updated.solvedTacticalIds,
      puzzleStreak: updated.puzzleStreak,
      bestStreak: updated.bestStreak,
      rushHighScore: updated.rushHighScore,
    },
  });
});

// Interactive lessons + custom Gemini lessons
app.get('/api/lessons', (_req, res) => {
  const state = getProfileState();
  const completedSet = new Set(state.completedLessons);
  const lessons = INTERACTIVE_LESSONS.map((l) => ({
    ...l,
    completed: completedSet.has(l.id),
  }));
  res.json({
    lessons,
    customLessons: state.customLessons,
  });
});

app.post('/api/lessons/:id/complete', (req, res) => {
  const { id } = req.params;
  const updated = updateProfileState((state) => {
    const set = new Set(state.completedLessons);
    set.add(id);
    return { ...state, completedLessons: Array.from(set) };
  });
  res.json({ ok: true, completedLessons: updated.completedLessons });
});

// AI Coach: key-moments full game review
app.post('/api/coach/review', async (req, res) => {
  try {
    const payload = req.body || {};
    const review = await generateGameCoachReview(payload);
    if (payload.gameId && getAnalysis(payload.gameId)) {
      patchAnalysis(payload.gameId, (existing) => ({
        ...existing,
        coachReview: {
          ...review,
          moveComments: {
            ...(existing.coachReview?.moveComments || {}),
            ...(review.moveComments || {}),
          },
        },
      }));
    }
    res.json(review);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// AI Coach: comment ALL moves of a game in chunks
app.post('/api/coach/review-all', async (req, res) => {
  try {
    const payload = req.body || {};
    const result = await generateFullGameMoveComments(payload);
    let mergedReview = null;
    if (payload.gameId && getAnalysis(payload.gameId)) {
      const updated = patchAnalysis(payload.gameId, (existing) => {
        const base = existing.coachReview || {
          source: result.source,
          model: result.model,
          generatedAt: new Date().toISOString(),
          summary: '',
          strengths: [],
          improvements: [],
          moveComments: {},
        };
        return {
          ...existing,
          coachReview: {
            ...base,
            source: result.source === 'gemini' ? 'gemini' : base.source,
            model: result.model || base.model,
            hasAllMoves: true,
            moveComments: {
              ...(base.moveComments || {}),
              ...(result.moveComments || {}),
            },
          },
        };
      });
      mergedReview = updated?.coachReview || null;
    }
    res.json(mergedReview || result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// AI Coach: single move explanation or Q&A
app.post('/api/coach/move', async (req, res) => {
  try {
    const result = await explainSingleMove(req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// AI Coach: tactical / personal puzzle explanation
app.post('/api/coach/puzzle-explain', async (req, res) => {
  try {
    const result = await explainPuzzleSolution(req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// AI Coach: custom lesson generator (persisted)
app.post('/api/coach/lesson', async (req, res) => {
  try {
    const lesson = await generateCustomLesson(req.body || {});
    updateProfileState((state) => ({
      ...state,
      customLessons: [lesson, ...(state.customLessons || [])].slice(0, 30),
    }));
    res.json(lesson);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// AI Coach: aggregated Insights study plan (persisted)
app.post('/api/coach/insights', async (req, res) => {
  try {
    const result = await generateInsightsPlan(req.body || {});
    updateProfileState((state) => ({
      ...state,
      savedInsightsPlan: result,
    }));
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Serve built frontend when dist/ exists
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^(?!\/api\/).*/, (_req, res) => {
    const indexHtml = path.join(distDir, 'index.html');
    if (fs.existsSync(indexHtml)) {
      res.sendFile(indexHtml);
    } else {
      res.status(404).send('Build mancante. Esegui npm run build.');
    }
  });
}

app.listen(PORT, () => {
  console.log(`[chess-coach] Server running at http://localhost:${PORT}`);
  console.log(`[chess-coach] Default user: ${DEFAULT_USERNAME} | Gemini key configured: ${hasGeminiKey()}`);
});
