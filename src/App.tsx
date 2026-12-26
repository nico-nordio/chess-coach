import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crown,
  ListChecks,
  Sparkles,
  BarChart3,
  Puzzle,
  GraduationCap,
  Volume2,
  VolumeX,
  Palette,
  Cpu,
} from 'lucide-react';
import type {
  AppTab,
  BoardTheme,
  EngineMode,
  EngineStatus,
  GameAnalysis,
  GameRecord,
  GeminiHealth,
  InsightsCoachPlan,
  MoveAnalysis,
  NotationLang,
  PersonalPuzzle,
  PlayerProfile,
  UserColor,
} from './types/chess';
import { getSharedStockfish } from './engine/stockfishClient';
import { getPrefs, savePref } from './utils/prefs';
import { GamesView } from './components/GamesView';
import { ReviewView } from './components/ReviewView';
import { InsightsView } from './components/InsightsView';
import { PuzzlesView } from './components/PuzzlesView';
import { AcademyView } from './components/AcademyView';

export function App() {
  const initialPrefs = useMemo(() => getPrefs(), []);

  const [activeTab, setActiveTab] = useState<AppTab>('games');
  const [username, setUsername] = useState('Belugaexe');
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [games, setGames] = useState<GameRecord[]>([]);
  const [analyses, setAnalyses] = useState<GameAnalysis[]>([]);
  const [selectedAnalysis, setSelectedAnalysis] = useState<GameAnalysis | null>(null);
  const [loadingGames, setLoadingGames] = useState(false);
  const [gamesError, setGamesError] = useState<string | null>(null);
  const [geminiHealth, setGeminiHealth] = useState<GeminiHealth | null>(null);
  const [engineStatus, setEngineStatus] = useState<EngineStatus | null>(null);
  const [savedInsightsPlan, setSavedInsightsPlan] = useState<InsightsCoachPlan | null>(null);

  // Preferences
  const [boardTheme, setBoardTheme] = useState<BoardTheme>(initialPrefs.boardTheme);
  const [soundMuted, setSoundMuted] = useState<boolean>(initialPrefs.soundMuted);
  const [showEngineArrows, setShowEngineArrows] = useState<boolean>(initialPrefs.showEngineArrows);
  const [autoCoachReview, setAutoCoachReview] = useState<boolean>(initialPrefs.autoCoachReview);
  const [notationLang, setNotationLang] = useState<NotationLang>(initialPrefs.notationLang);
  const [engineMode, setEngineMode] = useState<EngineMode>(initialPrefs.engineMode);

  // Analysis & batch state
  const [analyzingGameId, setAnalyzingGameId] = useState<string | null>(null);
  const [analyzeProgress, setAnalyzeProgress] = useState<{
    current: number;
    total: number;
    message: string;
  } | null>(null);
  const [batchStatus, setBatchStatus] = useState<{ current: number; total: number } | null>(null);
  const batchCancelRef = useRef(false);

  const [generatingReview, setGeneratingReview] = useState(false);
  const [generatingAllMoves, setGeneratingAllMoves] = useState(false);

  const useNativeEngine = engineMode === 'native' && Boolean(engineStatus?.nativeAvailable);

  const handleSetTheme = (t: BoardTheme) => {
    setBoardTheme(t);
    savePref('boardTheme', t);
  };
  const handleToggleMute = () => {
    const next = !soundMuted;
    setSoundMuted(next);
    savePref('soundMuted', next);
  };
  const handleToggleArrows = (val: boolean) => {
    setShowEngineArrows(val);
    savePref('showEngineArrows', val);
  };
  const handleToggleAutoCoach = (val: boolean) => {
    setAutoCoachReview(val);
    savePref('autoCoachReview', val);
  };
  const handleToggleNotation = () => {
    const next: NotationLang = notationLang === 'it' ? 'en' : 'it';
    setNotationLang(next);
    savePref('notationLang', next);
  };
  const handleToggleEngineMode = () => {
    if (!engineStatus?.nativeAvailable) return;
    const next: EngineMode = engineMode === 'native' ? 'wasm' : 'native';
    setEngineMode(next);
    savePref('engineMode', next);
  };

  const fetchAnalyses = useCallback(async () => {
    try {
      const res = await fetch('/api/analyses');
      if (!res.ok) return;
      const data = await res.json();
      setAnalyses(Array.isArray(data.analyses) ? data.analyses : []);
    } catch {
      // ignore
    }
  }, []);

  const loadUser = useCallback(async (user: string, refresh = false) => {
    setLoadingGames(true);
    setGamesError(null);
    try {
      const qs = refresh ? '?refresh=1' : '';
      const [profRes, gamesRes] = await Promise.all([
        fetch(`/api/player/${encodeURIComponent(user)}${qs}`),
        fetch(`/api/games/${encodeURIComponent(user)}${qs}`),
      ]);
      if (!profRes.ok) {
        const err = await profRes.json().catch(() => ({}));
        throw new Error(err.error || 'Impossibile caricare il profilo Chess.com');
      }
      if (!gamesRes.ok) {
        const err = await gamesRes.json().catch(() => ({}));
        throw new Error(err.error || 'Impossibile caricare le partite da Chess.com');
      }
      const profData = await profRes.json();
      const gamesData = await gamesRes.json();
      setProfile(profData);
      setGames(Array.isArray(gamesData.games) ? gamesData.games : []);
    } catch (err) {
      setGamesError(err instanceof Error ? err.message : 'Errore caricamento dati');
    } finally {
      setLoadingGames(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [cfgRes, stateRes, engRes] = await Promise.all([
          fetch('/api/config'),
          fetch('/api/state'),
          fetch('/api/engine/status'),
        ]);
        const cfg = cfgRes.ok ? await cfgRes.json() : { defaultUsername: 'Belugaexe' };
        if (stateRes.ok && !cancelled) {
          const st = await stateRes.json();
          if (st.savedInsightsPlan) setSavedInsightsPlan(st.savedInsightsPlan);
        }
        if (engRes.ok && !cancelled) {
          setEngineStatus(await engRes.json());
        }
        const defaultUser = cfg.defaultUsername || 'Belugaexe';
        if (!cancelled) {
          setUsername(defaultUser);
          loadUser(defaultUser);
          fetchAnalyses();
        }
      } catch {
        if (!cancelled) {
          loadUser('Belugaexe');
          fetchAnalyses();
        }
      }

      try {
        const healthRes = await fetch('/api/coach/health');
        if (healthRes.ok && !cancelled) {
          setGeminiHealth(await healthRes.json());
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadUser, fetchAnalyses]);

  const upsertAnalysisState = (saved: GameAnalysis) => {
    setAnalyses((prev) => {
      const idx = prev.findIndex((a) => a.gameId === saved.gameId);
      if (idx === -1) return [saved, ...prev];
      const next = [...prev];
      next[idx] = saved;
      return next;
    });
    setGames((prev) =>
      prev.map((g) =>
        g.id === saved.gameId
          ? {
              ...g,
              analyzed: true,
              analysisSummary: {
                depth: saved.depth,
                whiteAccuracy: saved.whiteAccuracy,
                blackAccuracy: saved.blackAccuracy,
                userAccuracy: g.userColor === 'white' ? saved.whiteAccuracy : saved.blackAccuracy,
                estimatedElo: saved.estimatedElo || null,
                engineLabel: saved.engineLabel || undefined,
                counts: saved.counts,
                hasCoachReview: Boolean(saved.coachReview && saved.coachReview.source === 'gemini'),
                analyzedAt: saved.analyzedAt,
              },
            }
          : g
      )
    );
  };

  const requestKeyMomentsReview = async (target: GameAnalysis): Promise<GameAnalysis> => {
    const candidates = target.moves.filter((m) =>
      ['brilliant', 'great', 'blunder', 'mistake', 'miss', 'inaccuracy'].includes(m.classification)
    );
    const sorted = [...candidates].sort((a, b) => {
      const score = (m: MoveAnalysis) =>
        (m.isUser ? 12 : 0) +
        (m.classification === 'brilliant' || m.classification === 'blunder' ? 20 : 0) +
        m.winLoss;
      return score(b) - score(a);
    });
    const criticalMoves = sorted.slice(0, 14).sort((a, b) => a.ply - b.ply);

    const res = await fetch('/api/coach/review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gameId: target.gameId,
        userUsername: target.userUsername,
        userColor: target.userColor,
        userRating: target.userRating,
        opponentUsername: target.opponentUsername,
        opponentRating: target.opponentRating,
        openingName: target.openingName,
        timeClass: target.timeClass,
        resultLabel:
          target.userResult === 'win'
            ? 'Vittoria'
            : target.userResult === 'loss'
              ? 'Sconfitta'
              : 'Patta',
        whiteAcc: target.whiteAccuracy,
        blackAcc: target.blackAccuracy,
        phaseAcc: target.phaseAccuracy[target.userColor],
        criticalMoves: criticalMoves.map((m) => ({
          ply: m.ply,
          moveNumber: m.moveNumber,
          color: m.color,
          isUser: m.isUser,
          san: m.san,
          classification: m.classification,
          evalBefore: m.evalBefore,
          evalAfter: m.evalAfter,
          winLoss: m.winLoss,
          bestMoveSan: m.bestMoveSan,
          pvSan: m.pvSan,
          clockSec: m.clockSec,
          fenBefore: m.fenBefore,
        })),
      }),
    });
    const review = await res.json();
    const updated: GameAnalysis = {
      ...target,
      coachReview: {
        ...review,
        moveComments: {
          ...(target.coachReview?.moveComments || {}),
          ...(review.moveComments || {}),
        },
      },
    };
    upsertAnalysisState(updated);
    return updated;
  };

  // Run analysis via Native Stockfish 19 SSE or fallback WASM
  const runNativeAnalysisStream = async (game: GameRecord, depth: number): Promise<GameAnalysis> => {
    const res = await fetch('/api/engine/analyze-stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ game, depth }),
    });
    if (!res.ok || !res.body) {
      throw new Error('Impossibile avviare il motore nativo');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let resultAnalysis: GameAnalysis | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop() || '';

      for (const chunk of parts) {
        const line = chunk.trim();
        if (!line.startsWith('data:')) continue;
        const json = JSON.parse(line.slice(5).trim());
        if (json.type === 'progress') {
          setAnalyzeProgress({
            current: json.current,
            total: json.total,
            message: json.message,
          });
        } else if (json.type === 'error') {
          throw new Error(json.message || 'Errore motore nativo');
        } else if (json.type === 'done' && json.analysis) {
          resultAnalysis = json.analysis;
        }
      }
    }

    if (!resultAnalysis) {
      throw new Error('Analisi nativa terminata senza risultati');
    }
    return resultAnalysis;
  };

  const runSingleAnalysis = async (game: GameRecord, depth?: number, switchToReview = true) => {
    const chosenDepth = depth ?? (useNativeEngine ? 16 : 13);
    setAnalyzingGameId(game.id);
    setAnalyzeProgress({
      current: 0,
      total: 1,
      message: useNativeEngine ? `Avvio ${engineStatus?.engineName || 'Stockfish 19'}...` : 'Avvio Stockfish WASM...',
    });

    try {
      let saved: GameAnalysis;
      if (useNativeEngine) {
        saved = await runNativeAnalysisStream(game, chosenDepth);
      } else {
        const engine = getSharedStockfish();
        const result = await engine.analyzeGame(game, { depth: chosenDepth }, (p) => setAnalyzeProgress(p));
        const saveRes = await fetch(`/api/analyses/${encodeURIComponent(game.id)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(result),
        });
        saved = saveRes.ok ? await saveRes.json() : result;
      }

      upsertAnalysisState(saved);

      if (autoCoachReview) {
        setAnalyzeProgress({ current: 1, total: 1, message: 'Generazione commento Coach AI...' });
        try {
          saved = await requestKeyMomentsReview(saved);
        } catch {
          // ignore
        }
      }

      if (switchToReview) {
        setSelectedAnalysis(saved);
        setActiveTab('review');
      }
      return saved;
    } catch (err) {
      setGamesError(err instanceof Error ? err.message : 'Errore analisi Stockfish');
      return null;
    } finally {
      setAnalyzingGameId(null);
      setAnalyzeProgress(null);
    }
  };

  const handleBatchAnalyze = async (gamesToRun: GameRecord[]) => {
    if (analyzingGameId || gamesToRun.length === 0) return;
    batchCancelRef.current = false;
    setBatchStatus({ current: 1, total: gamesToRun.length });
    for (let i = 0; i < gamesToRun.length; i++) {
      if (batchCancelRef.current) break;
      setBatchStatus({ current: i + 1, total: gamesToRun.length });
      await runSingleAnalysis(gamesToRun[i], useNativeEngine ? 15 : 12, false);
    }
    setBatchStatus(null);
  };

  const handleImportPgn = async (payload: {
    pgn: string;
    userColor: UserColor;
    openingName?: string;
    opponentUsername?: string;
    opponentRating?: number;
    result?: string;
    source?: 'pgn' | 'sparring';
  }) => {
    const res = await fetch('/api/games/import-pgn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        userUsername: username,
        userRating: profile?.stats?.rapid?.last?.rating || 0,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Errore importazione PGN');
    }
    const data = await res.json();
    const game: GameRecord = data.game;
    setGames((prev) => [game, ...prev]);
    return game;
  };

  const handleOpenGame = async (game: GameRecord) => {
    const inMemory = analyses.find((a) => a.gameId === game.id);
    if (inMemory) {
      setSelectedAnalysis(inMemory);
      setActiveTab('review');
      return;
    }
    try {
      const res = await fetch(`/api/analyses/${encodeURIComponent(game.id)}`);
      if (res.ok) {
        const data = await res.json();
        setSelectedAnalysis(data);
        setActiveTab('review');
      }
    } catch {
      // ignore
    }
  };

  const handleReanalyze = async (depth: number) => {
    if (!selectedAnalysis) return;
    const game = games.find((g) => g.id === selectedAnalysis.gameId) || {
      id: selectedAnalysis.gameId,
      url: selectedAnalysis.gameUrl || '',
      endTime: 0,
      date: selectedAnalysis.date,
      timeClass: selectedAnalysis.timeClass,
      timeControl: '',
      rated: true,
      rules: 'chess',
      pgn: selectedAnalysis.pgn,
      eco: selectedAnalysis.eco || '',
      ecoUrl: '',
      openingName: selectedAnalysis.openingName,
      termination: '',
      white: {
        username: selectedAnalysis.userColor === 'white' ? selectedAnalysis.userUsername : selectedAnalysis.opponentUsername,
        rating: selectedAnalysis.userColor === 'white' ? selectedAnalysis.userRating : selectedAnalysis.opponentRating,
        result: '',
      },
      black: {
        username: selectedAnalysis.userColor === 'black' ? selectedAnalysis.userUsername : selectedAnalysis.opponentUsername,
        rating: selectedAnalysis.userColor === 'black' ? selectedAnalysis.userRating : selectedAnalysis.opponentRating,
        result: '',
      },
      userColor: selectedAnalysis.userColor,
      userResult: selectedAnalysis.userResult,
      userResultDetail: '',
      opponentUsername: selectedAnalysis.opponentUsername,
      opponentRating: selectedAnalysis.opponentRating,
      userRating: selectedAnalysis.userRating,
      clocks: selectedAnalysis.moves.map((m) => m.clockSec ?? 0),
      chessComAccuracy: null,
    };
    await runSingleAnalysis(game, depth, true);
  };

  const handleGenerateReview = async () => {
    if (!selectedAnalysis || generatingReview) return;
    setGeneratingReview(true);
    try {
      const updated = await requestKeyMomentsReview(selectedAnalysis);
      setSelectedAnalysis(updated);
    } finally {
      setGeneratingReview(false);
    }
  };

  const handleGenerateAllMoves = async () => {
    if (!selectedAnalysis || generatingAllMoves) return;
    setGeneratingAllMoves(true);
    try {
      const res = await fetch('/api/coach/review-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: selectedAnalysis.gameId,
          openingName: selectedAnalysis.openingName,
          userColor: selectedAnalysis.userColor,
          moves: selectedAnalysis.moves.map((m) => ({
            ply: m.ply,
            moveNumber: m.moveNumber,
            color: m.color,
            isUser: m.isUser,
            san: m.san,
            classification: m.classification,
            evalBefore: m.evalBefore,
            evalAfter: m.evalAfter,
            bestMoveSan: m.bestMoveSan,
            pvSan: m.pvSan,
          })),
        }),
      });
      if (res.ok) {
        const mergedReview = await res.json();
        const updated: GameAnalysis = {
          ...selectedAnalysis,
          coachReview: mergedReview.moveComments
            ? {
                ...(selectedAnalysis.coachReview || {
                  source: mergedReview.source || 'gemini',
                  generatedAt: new Date().toISOString(),
                  summary: '',
                  strengths: [],
                  improvements: [],
                  moveComments: {},
                }),
                ...mergedReview,
              }
            : selectedAnalysis.coachReview,
        };
        setSelectedAnalysis(updated);
        upsertAnalysisState(updated);
      }
    } finally {
      setGeneratingAllMoves(false);
    }
  };

  const handleAskMove = async (move: MoveAnalysis, question?: string): Promise<string> => {
    if (!selectedAnalysis) return '';
    try {
      const res = await fetch('/api/coach/move', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fenBefore: move.fenBefore,
          fenAfter: move.fenAfter,
          moveNumber: move.moveNumber,
          color: move.color,
          san: move.san,
          classification: move.classification,
          evalBefore: move.evalBefore,
          evalAfter: move.evalAfter,
          bestMoveSan: move.bestMoveSan,
          pvSan: move.pvSan,
          openingName: selectedAnalysis.openingName,
          userColor: selectedAnalysis.userColor,
          question,
        }),
      });
      const data = await res.json();
      const explanation = data.explanation || 'Nessuna spiegazione disponibile.';

      if (!question && explanation) {
        const patchRes = await fetch(
          `/api/analyses/${encodeURIComponent(selectedAnalysis.gameId)}/comment/${move.ply}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ comment: explanation }),
          }
        );
        if (patchRes.ok) {
          const pData = await patchRes.json();
          const updated: GameAnalysis = { ...selectedAnalysis, coachReview: pData.coachReview };
          setSelectedAnalysis(updated);
          upsertAnalysisState(updated);
        }
      }

      return explanation;
    } catch {
      return 'Errore nella comunicazione con il Coach.';
    }
  };

  // Build PersonalPuzzle list with Spaced Repetition status
  const puzzles = useMemo<PersonalPuzzle[]>(() => {
    const now = Date.now();
    const list: PersonalPuzzle[] = [];
    for (const a of analyses) {
      const statuses = a.puzzleStatuses || {};
      for (const m of a.moves) {
        if (
          m.isUser &&
          ['blunder', 'mistake', 'miss'].includes(m.classification) &&
          m.bestMoveUci &&
          m.bestMoveUci.length >= 4 &&
          m.bestMoveUci.toLowerCase() !== m.uci.toLowerCase()
        ) {
          const st = statuses[String(m.ply)] || {};
          const nextReviewAt = st.nextReviewAt || null;
          const isDue = !nextReviewAt || new Date(nextReviewAt).getTime() <= now;
          list.push({
            id: `${a.gameId}:${m.ply}`,
            gameId: a.gameId,
            ply: m.ply,
            moveNumber: m.moveNumber,
            color: m.color,
            userColor: a.userColor,
            openingName: a.openingName,
            opponentUsername: a.opponentUsername,
            date: a.date,
            timeClass: a.timeClass,
            fenBefore: m.fenBefore,
            playedSan: m.san,
            playedUci: m.uci,
            bestMoveUci: m.bestMoveUci,
            bestMoveSan: m.bestMoveSan,
            pvSan: m.pvSan,
            classification: m.classification,
            tacticalTag: m.tacticalTag || null,
            tacticalDetail: m.tacticalDetail || '',
            winLoss: m.winLoss,
            evalBefore: m.evalBefore,
            evalAfter: m.evalAfter,
            solved: Boolean(st.solved),
            attempted: Boolean(st.attempted),
            box: st.box || 0,
            streak: st.streak || 0,
            nextReviewAt,
            isDue,
          });
        }
      }
    }
    return list.sort((a, b) => Number(b.isDue) - Number(a.isDue) || b.winLoss - a.winLoss);
  }, [analyses]);

  const dueCount = puzzles.filter((p) => p.isDue).length;

  const handleUpdatePuzzleStatus = async (
    gameId: string,
    ply: number,
    solved: boolean,
    attempted: boolean
  ) => {
    try {
      const res = await fetch(`/api/puzzles/${encodeURIComponent(gameId)}/${ply}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ solved, attempted }),
      });
      if (res.ok) {
        const data = await res.json();
        setAnalyses((prev) =>
          prev.map((a) => (a.gameId === gameId ? { ...a, puzzleStatuses: data.puzzleStatuses } : a))
        );
      }
    } catch {
      // ignore
    }
  };

  const handleOpenGameById = (gameId: string) => {
    const found = analyses.find((a) => a.gameId === gameId);
    if (found) {
      setSelectedAnalysis(found);
      setActiveTab('review');
    }
  };

  return (
    <div className="min-h-screen bg-[#0f1419] text-[#e7eef5]">
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0f1419]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          {/* Logo */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg shadow-emerald-950/50">
              <Crown className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-base font-extrabold leading-tight tracking-tight text-white">
                Chess Coach 360° Pro
              </h1>
              <p className="text-[11px] text-slate-400">
                {useNativeEngine ? engineStatus?.engineName : 'Stockfish 18 WASM'} • Gemini AI
              </p>
            </div>
          </div>

          {/* Nav tabs */}
          <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-800 bg-[#151b22] p-1">
            {[
              { id: 'games' as const, label: 'Partite', icon: ListChecks },
              { id: 'review' as const, label: 'Review', icon: Sparkles },
              { id: 'insights' as const, label: 'Insights', icon: BarChart3 },
              {
                id: 'puzzles' as const,
                label: 'Puzzle',
                icon: Puzzle,
                badge: dueCount > 0 ? dueCount : undefined,
              },
              { id: 'academy' as const, label: 'Accademia', icon: GraduationCap },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active ? 'bg-emerald-600 text-white shadow' : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span className={`ml-0.5 rounded-full px-1.5 font-mono text-[10px] font-bold ${active ? 'bg-white/20 text-white' : 'bg-amber-500/20 text-amber-300'}`}>
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Engine toggle */}
            <button
              type="button"
              onClick={handleToggleEngineMode}
              disabled={!engineStatus?.nativeAvailable}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                useNativeEngine
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'border-slate-800 bg-[#151b22] text-slate-400'
              }`}
              title={engineStatus?.nativeAvailable ? 'Clicca per cambiare motore (Nativo / WASM)' : 'Stockfish nativo non installato'}
            >
              <Cpu className="h-3.5 w-3.5" />
              {useNativeEngine ? `SF19 (${engineStatus?.threads}T)` : 'WASM'}
            </button>

            {/* Notation toggle IT / EN */}
            <button
              type="button"
              onClick={handleToggleNotation}
              className="rounded-lg border border-slate-800 bg-[#151b22] px-2 py-1 font-mono text-[11px] font-bold text-slate-200 transition hover:border-sky-500/40 hover:text-sky-300"
              title="Cambia notazione scacchistica (Italiana C/A/T/D/R ↔ Inglese N/B/R/Q/K)"
            >
              {notationLang.toUpperCase()}
            </button>

            {/* Theme selector */}
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#151b22] px-2 py-1">
              <Palette className="h-3.5 w-3.5 text-slate-400" />
              <select
                value={boardTheme}
                onChange={(e) => handleSetTheme(e.target.value as BoardTheme)}
                className="bg-transparent text-[11px] font-medium text-slate-200 focus:outline-none"
              >
                <option value="classic" className="bg-[#151b22]">Verde</option>
                <option value="wood" className="bg-[#151b22]">Legno</option>
                <option value="slate" className="bg-[#151b22]">Ardesia</option>
                <option value="ocean" className="bg-[#151b22]">Oceano</option>
              </select>
            </div>

            {/* Sound */}
            <button
              type="button"
              onClick={handleToggleMute}
              className="rounded-lg border border-slate-800 bg-[#151b22] p-1.5 text-slate-300 hover:text-white"
              title={soundMuted ? 'Attiva suoni' : 'Silenzia suoni'}
            >
              {soundMuted ? <VolumeX className="h-4 w-4 text-slate-500" /> : <Volume2 className="h-4 w-4 text-emerald-400" />}
            </button>

            {/* Gemini dot */}
            <div
              className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-[#151b22] px-2.5 py-1.5 text-[11px] 2xl:flex"
              title={geminiHealth?.message || 'Stato Gemini AI Coach'}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  geminiHealth?.ok ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : geminiHealth?.configured ? 'bg-amber-400' : 'bg-slate-500'
                }`}
              />
              <span className="font-medium text-slate-300">
                {geminiHealth?.ok ? geminiHealth.model || 'Gemini OK' : 'Coach'}
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 py-5">
        {activeTab === 'games' && (
          <GamesView
            username={username}
            profile={profile}
            games={games}
            loading={loadingGames}
            error={gamesError}
            analyzingGameId={analyzingGameId}
            analyzeProgress={analyzeProgress}
            batchStatus={batchStatus}
            autoCoachReview={autoCoachReview}
            onToggleAutoCoach={handleToggleAutoCoach}
            onChangeUsername={(u) => {
              setUsername(u);
              loadUser(u);
            }}
            onRefresh={() => loadUser(username, true)}
            onAnalyzeGame={(g) => runSingleAnalysis(g, undefined, true)}
            onBatchAnalyze={handleBatchAnalyze}
            onCancelBatch={() => {
              batchCancelRef.current = true;
            }}
            onImportPgn={async (payload) => {
              await handleImportPgn({ ...payload, source: 'pgn' });
            }}
            onOpenGame={handleOpenGame}
          />
        )}

        {activeTab === 'review' && (
          <ReviewView
            analysis={selectedAnalysis}
            analyzing={Boolean(analyzingGameId)}
            analyzeProgress={analyzeProgress}
            generatingReview={generatingReview}
            generatingAllMoves={generatingAllMoves}
            boardTheme={boardTheme}
            notationLang={notationLang}
            nativeEngineAvailable={useNativeEngine}
            showEngineArrows={showEngineArrows}
            onToggleArrows={handleToggleArrows}
            onReanalyze={handleReanalyze}
            onGenerateReview={handleGenerateReview}
            onGenerateAllMoves={handleGenerateAllMoves}
            onAskMove={handleAskMove}
            onBackToGames={() => setActiveTab('games')}
          />
        )}

        {activeTab === 'insights' && (
          <InsightsView
            username={username}
            games={games}
            analyses={analyses}
            initialPlan={savedInsightsPlan}
            onPlanSaved={(p) => setSavedInsightsPlan(p)}
            onOpenAnalysis={(a) => {
              setSelectedAnalysis(a);
              setActiveTab('review');
            }}
          />
        )}

        {activeTab === 'puzzles' && (
          <PuzzlesView
            puzzles={puzzles}
            boardTheme={boardTheme}
            notationLang={notationLang}
            onUpdateStatus={handleUpdatePuzzleStatus}
            onOpenGameById={handleOpenGameById}
            onGoToGames={() => setActiveTab('games')}
          />
        )}

        {activeTab === 'academy' && (
          <AcademyView
            username={username}
            userRating={profile?.stats?.rapid?.last?.rating || 500}
            games={games}
            boardTheme={boardTheme}
            notationLang={notationLang}
            onSaveAndAnalyzeSparring={async (payload) => {
              const savedGame = await handleImportPgn({
                ...payload,
                openingName: `Sparring vs CoachBot-${payload.opponentRating}`,
                source: 'sparring',
              });
              await runSingleAnalysis(savedGame, useNativeEngine ? 15 : 12, true);
            }}
          />
        )}
      </main>
    </div>
  );
}

export default App;
