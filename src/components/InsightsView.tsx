import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Clock,
  Sparkles,
  Loader2,
  Target,
  TrendingUp,
  BookOpen,
  AlertTriangle,
  Radar,
  Zap,
} from 'lucide-react';
import type { GameAnalysis, GameRecord, InsightsCoachPlan, TacticalTag } from '../types/chess';
import { TACTICAL_TAG_META } from '../engine/tacticsDetector';

interface InsightsViewProps {
  username: string;
  games: GameRecord[];
  analyses: GameAnalysis[];
  initialPlan?: InsightsCoachPlan | null;
  onPlanSaved?: (plan: InsightsCoachPlan) => void;
  onOpenAnalysis: (analysis: GameAnalysis) => void;
}

export const InsightsView: React.FC<InsightsViewProps> = ({
  username,
  games,
  analyses,
  initialPlan = null,
  onPlanSaved,
  onOpenAnalysis,
}) => {
  const [plan, setPlan] = useState<InsightsCoachPlan | null>(initialPlan);
  const [generating, setGenerating] = useState(false);
  const [ratingTab, setRatingTab] = useState<'rapid' | 'blitz' | 'bullet'>('rapid');

  useEffect(() => {
    if (initialPlan) setPlan(initialPlan);
  }, [initialPlan]);

  const ratingSeries = useMemo(() => {
    return games
      .filter((g) => g.source !== 'pgn' && g.source !== 'sparring' && g.timeClass === ratingTab && g.userRating > 0 && g.date)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .map((g) => ({ rating: g.userRating, date: g.date, result: g.userResult }));
  }, [games, ratingTab]);

  const accuracySeries = useMemo(() => {
    return [...analyses]
      .sort((a, b) => new Date(a.date || a.analyzedAt).getTime() - new Date(b.date || b.analyzedAt).getTime())
      .map((a) => ({
        id: a.gameId,
        acc: Math.round(a.userColor === 'white' ? a.whiteAccuracy : a.blackAccuracy),
        opp: a.opponentUsername,
        date: a.date || a.analyzedAt,
      }));
  }, [analyses]);

  const stats = useMemo(() => {
    const totalGames = games.length;
    const wins = games.filter((g) => g.userResult === 'win').length;
    const draws = games.filter((g) => g.userResult === 'draw').length;
    const losses = games.filter((g) => g.userResult === 'loss').length;

    const whiteGames = games.filter((g) => g.userColor === 'white');
    const blackGames = games.filter((g) => g.userColor === 'black');
    const whiteWinRate = whiteGames.length
      ? Math.round((whiteGames.filter((g) => g.userResult === 'win').length / whiteGames.length) * 100)
      : 0;
    const blackWinRate = blackGames.length
      ? Math.round((blackGames.filter((g) => g.userResult === 'win').length / blackGames.length) * 100)
      : 0;

    const openingMap = new Map<
      string,
      { name: string; color: string; wins: number; draws: number; losses: number; accs: number[] }
    >();
    for (const g of games) {
      const key = `${g.openingName}||${g.userColor}`;
      const existing = openingMap.get(key) || {
        name: g.openingName,
        color: g.userColor,
        wins: 0,
        draws: 0,
        losses: 0,
        accs: [],
      };
      if (g.userResult === 'win') existing.wins += 1;
      else if (g.userResult === 'draw') existing.draws += 1;
      else existing.losses += 1;
      if (typeof g.analysisSummary?.userAccuracy === 'number') {
        existing.accs.push(g.analysisSummary.userAccuracy);
      }
      openingMap.set(key, existing);
    }

    const openings = Array.from(openingMap.values())
      .map((o) => {
        const total = o.wins + o.draws + o.losses;
        const winRate = total ? Math.round((o.wins / total) * 100) : 0;
        const avgAcc = o.accs.length
          ? Math.round(o.accs.reduce((a, b) => a + b, 0) / o.accs.length)
          : null;
        return { ...o, total, winRate, avgAcc };
      })
      .sort((a, b) => b.total - a.total)
      .slice(0, 12);

    const avgAccuracy = analyses.length
      ? Math.round(
          analyses.reduce((sum, a) => sum + (a.userColor === 'white' ? a.whiteAccuracy : a.blackAccuracy), 0) /
            analyses.length
        )
      : null;

    const eloList = analyses
      .map((a) => a.estimatedElo?.[a.userColor])
      .filter((v): v is number => typeof v === 'number' && v > 0);
    const avgGameRating = eloList.length
      ? Math.round(eloList.reduce((s, v) => s + v, 0) / eloList.length)
      : null;

    const avgBlunders = analyses.length
      ? Math.round(
          (analyses.reduce((sum, a) => sum + a.counts[a.userColor].blunder, 0) / analyses.length) * 10
        ) / 10
      : null;

    const avgMistakes = analyses.length
      ? Math.round(
          (analyses.reduce((sum, a) => sum + a.counts[a.userColor].mistake, 0) / analyses.length) * 10
        ) / 10
      : null;

    const phaseSums = { opening: [] as number[], middlegame: [] as number[], endgame: [] as number[] };
    const errorPatterns = { opening: 0, middlegame: 0, endgame: 0, timeTrouble: 0 };
    const radarCounts: Partial<Record<TacticalTag, number>> = {};
    let radarTotal = 0;

    for (const a of analyses) {
      const p = a.phaseAccuracy[a.userColor];
      if (p.opening != null) phaseSums.opening.push(p.opening);
      if (p.middlegame != null) phaseSums.middlegame.push(p.middlegame);
      if (p.endgame != null) phaseSums.endgame.push(p.endgame);
      for (const m of a.moves) {
        if (!m.isUser) continue;
        if (['blunder', 'mistake', 'miss', 'inaccuracy'].includes(m.classification)) {
          if (m.tacticalTag) {
            radarCounts[m.tacticalTag] = (radarCounts[m.tacticalTag] || 0) + 1;
            radarTotal++;
          }
        }
        if (['blunder', 'mistake', 'miss'].includes(m.classification)) {
          errorPatterns[m.phase] += 1;
          if (m.clockSec !== null && m.clockSec < 30) errorPatterns.timeTrouble += 1;
        }
      }
    }

    const radarItems = (Object.entries(radarCounts) as Array<[TacticalTag, number]>)
      .map(([tag, count]) => ({
        tag,
        count,
        pct: radarTotal ? Math.round((count / radarTotal) * 100) : 0,
        meta: TACTICAL_TAG_META[tag],
      }))
      .sort((a, b) => b.count - a.count);

    const avgArr = (arr: number[]) =>
      arr.length ? Math.round(arr.reduce((x, y) => x + y, 0) / arr.length) : null;
    const phaseAvg = {
      opening: avgArr(phaseSums.opening),
      middlegame: avgArr(phaseSums.middlegame),
      endgame: avgArr(phaseSums.endgame),
    };

    const buckets = {
      high: { label: '> 2 min', moves: 0, errors: 0 },
      mid: { label: '30s – 2 min', moves: 0, errors: 0 },
      low: { label: '< 30s (time trouble)', moves: 0, errors: 0 },
    };
    for (const a of analyses) {
      for (const m of a.moves) {
        if (!m.isUser || m.clockSec === null) continue;
        const b = m.clockSec > 120 ? buckets.high : m.clockSec >= 30 ? buckets.mid : buckets.low;
        b.moves += 1;
        if (['blunder', 'mistake', 'miss'].includes(m.classification)) b.errors += 1;
      }
    }

    return {
      totalGames,
      wins,
      draws,
      losses,
      winRate: totalGames ? Math.round((wins / totalGames) * 100) : 0,
      whiteWinRate,
      blackWinRate,
      analyzedCount: analyses.length,
      avgAccuracy,
      avgGameRating,
      avgBlunders,
      avgMistakes,
      phaseAvg,
      errorPatterns,
      radarItems,
      radarTotal,
      openings,
      timeBuckets: [buckets.high, buckets.mid, buckets.low],
    };
  }, [games, analyses]);

  const handleGeneratePlan = async () => {
    setGenerating(true);
    try {
      const res = await fetch('/api/coach/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          totalGames: stats.totalGames,
          analyzedGames: stats.analyzedCount,
          winRate: stats.winRate,
          whiteWinRate: stats.whiteWinRate,
          blackWinRate: stats.blackWinRate,
          avgAccuracy: stats.avgAccuracy,
          avgGameRating: stats.avgGameRating,
          avgBlundersPerGame: stats.avgBlunders,
          avgMistakesPerGame: stats.avgMistakes,
          phaseAccuracy: stats.phaseAvg,
          errorPatterns: stats.errorPatterns,
          blunderRadar: stats.radarItems.map((r) => ({ tipo: r.meta.label, casi: r.count, pct: r.pct })),
          topOpenings: stats.openings.slice(0, 8),
          timeManagement: stats.timeBuckets,
        }),
      });
      const data = await res.json();
      setPlan(data);
      onPlanSaved?.(data);
    } finally {
      setGenerating(false);
    }
  };

  const renderLineChart = (values: number[], stroke: string, fill: string, minPad = 20) => {
    if (values.length < 2) return null;
    const width = 520;
    const height = 140;
    const minVal = Math.min(...values) - minPad;
    const maxVal = Math.max(...values) + minPad;
    const range = Math.max(maxVal - minVal, 1);
    const xOf = (i: number) => 8 + (i / (values.length - 1)) * (width - 16);
    const yOf = (v: number) => height - 14 - ((v - minVal) / range) * (height - 28);
    const line = values.map((v, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(v).toFixed(1)}`).join(' ');
    const area = `${line} L ${xOf(values.length - 1).toFixed(1)} ${height - 10} L ${xOf(0).toFixed(1)} ${height - 10} Z`;
    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[140px] w-full">
        <path d={area} fill={fill} />
        <path d={line} fill="none" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {values.map((v, i) => {
          const isEdge = i === 0 || i === values.length - 1 || v === Math.max(...values);
          if (!isEdge && values.length > 25) return null;
          return <circle key={i} cx={xOf(i)} cy={yOf(v)} r="3" fill={stroke} />;
        })}
      </svg>
    );
  };

  const rVals = ratingSeries.map((r) => r.rating);
  const rStart = rVals[0];
  const rCurrent = rVals[rVals.length - 1];
  const rPeak = rVals.length ? Math.max(...rVals) : 0;
  const rDelta = rVals.length >= 2 ? rCurrent - rStart : 0;

  return (
    <div className="space-y-5">
      {/* KPI row */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-[#151b22] p-4">
          <div className="text-xs font-medium text-slate-400">Partite / analizzate</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-extrabold text-white">{stats.totalGames}</span>
            <span className="font-mono text-sm font-semibold text-emerald-400">
              / {stats.analyzedCount}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {stats.wins}V • {stats.draws}P • {stats.losses}S ({stats.winRate}%)
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#151b22] p-4">
          <div className="text-xs font-medium text-slate-400">Precisione media</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-emerald-400">
            {stats.avgAccuracy != null ? `${stats.avgAccuracy}%` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {stats.analyzedCount === 0 ? 'Analizza una partita' : `Su ${stats.analyzedCount} partite`}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#151b22] p-4">
          <div className="flex items-center gap-1 text-xs font-medium text-slate-400">
            <Zap className="h-3.5 w-3.5 text-amber-400" />
            Game Rating medio
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-amber-300">
            {stats.avgGameRating != null ? stats.avgGameRating : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Performance stimata da Stockfish
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#151b22] p-4">
          <div className="text-xs font-medium text-slate-400">Errori medi a partita</div>
          <div className="mt-1 flex items-baseline gap-2 font-mono text-2xl font-extrabold">
            <span className="text-red-400">{stats.avgBlunders ?? '—'}</span>
            <span className="text-xs font-normal text-slate-400">gravi</span>
            <span className="text-orange-400">{stats.avgMistakes ?? '—'}</span>
            <span className="text-xs font-normal text-slate-400">errori</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Bianco {stats.whiteWinRate}% / Nero {stats.blackWinRate}% V
          </div>
        </div>
      </div>

      {/* Blunder Radar */}
      <div className="rounded-2xl border border-slate-800 bg-[#151b22] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <Radar className="h-4 w-4 text-red-400" />
            Blunder Radar — Perché sbagli?
          </h3>
          {stats.radarTotal > 0 && (
            <span className="font-mono text-xs text-slate-400">
              {stats.radarTotal} errori classificati
            </span>
          )}
        </div>
        {stats.radarItems.length === 0 ? (
          <p className="text-xs text-slate-400">
            Analizza le tue partite con Stockfish per scoprire la causa esatta dei tuoi errori (pezzi lasciati indifesi, catture gratis mancate, scacchi matti mancati, forchette subite...).
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {stats.radarItems.map((item) => (
              <div key={item.tag} className="rounded-xl border border-slate-800 bg-[#0f1419] p-3">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-100">{item.meta.label}</span>
                  <span className="font-mono text-slate-300">
                    <strong>{item.pct}%</strong> ({item.count})
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${item.pct}%`, backgroundColor: item.meta.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Rating & Accuracy Trend Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-[#151b22] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-white">
              <TrendingUp className="h-4 w-4 text-sky-400" />
              Andamento Rating
            </h3>
            <div className="flex gap-1">
              {(['rapid', 'blitz', 'bullet'] as const).map((tc) => (
                <button
                  key={tc}
                  type="button"
                  onClick={() => setRatingTab(tc)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase transition ${
                    ratingTab === tc ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {tc}
                </button>
              ))}
            </div>
          </div>
          {ratingSeries.length < 2 ? (
            <p className="py-10 text-center text-xs text-slate-500">
              Servono almeno 2 partite {ratingTab.toUpperCase()} nello storico.
            </p>
          ) : (
            <>
              <div className="mb-2 flex flex-wrap gap-4 text-xs">
                <span className="text-slate-400">
                  Attuale: <strong className="font-mono text-white">{rCurrent}</strong>
                </span>
                <span className="text-slate-400">
                  Picco: <strong className="font-mono text-amber-300">{rPeak}</strong>
                </span>
                <span className="text-slate-400">
                  Delta:{' '}
                  <strong className={`font-mono ${rDelta >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {rDelta >= 0 ? `+${rDelta}` : rDelta}
                  </strong>
                </span>
              </div>
              {renderLineChart(rVals, '#38bdf8', 'rgba(56, 189, 248, 0.14)', 15)}
            </>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#151b22] p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <BarChart3 className="h-4 w-4 text-emerald-400" />
            Andamento Precisione %
          </h3>
          {accuracySeries.length < 2 ? (
            <p className="py-10 text-center text-xs text-slate-500">
              Analizza almeno 2 partite per vedere il trend della precisione.
            </p>
          ) : (
            <>
              <div className="mb-2 flex gap-4 text-xs text-slate-400">
                <span>
                  Ultima:{' '}
                  <strong className="font-mono text-emerald-400">
                    {accuracySeries[accuracySeries.length - 1].acc}%
                  </strong>
                </span>
                <span>
                  Massima:{' '}
                  <strong className="font-mono text-white">
                    {Math.max(...accuracySeries.map((a) => a.acc))}%
                  </strong>
                </span>
              </div>
              {renderLineChart(
                accuracySeries.map((a) => a.acc),
                '#10b981',
                'rgba(16, 185, 129, 0.14)',
                5
              )}
            </>
          )}
        </div>
      </div>

      {/* Gemini AI Improvement Plan */}
      <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-[#15221e] to-[#151b22] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Piano di Miglioramento Coach AI</h3>
              <p className="text-xs text-slate-400">
                Analisi personalizzata dei dati reali di {username} (salvata automaticamente)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleGeneratePlan}
            disabled={generating || stats.totalGames === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Elaboro piano...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                {plan ? 'Rigenera piano' : 'Genera piano di allenamento'}
              </>
            )}
          </button>
        </div>

        {plan && (
          <div className="mt-4 space-y-3 border-t border-slate-700/60 pt-4">
            {plan.headline && <p className="text-sm font-semibold text-emerald-300">{plan.headline}</p>}
            <p className="text-sm leading-relaxed text-slate-200">{plan.plan}</p>
            {plan.priorities?.length > 0 && (
              <div className="grid gap-2 md:grid-cols-3">
                {plan.priorities.map((p, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-700/80 bg-[#0f1419]/80 p-3 text-xs text-slate-200">
                    <div className="mb-1 flex items-center gap-1.5 font-bold text-emerald-400">
                      <Target className="h-3.5 w-3.5" />
                      Priorità {idx + 1}
                    </div>
                    {p}
                  </div>
                ))}
              </div>
            )}
            {(plan.openingAdvice || plan.timeAdvice) && (
              <div className="grid gap-2 text-xs md:grid-cols-2">
                {plan.openingAdvice && (
                  <div className="rounded-xl border border-slate-800 bg-[#0f1419]/70 p-3 text-slate-300">
                    <span className="font-semibold text-amber-300">Aperture: </span>
                    {plan.openingAdvice}
                  </div>
                )}
                {plan.timeAdvice && (
                  <div className="rounded-xl border border-slate-800 bg-[#0f1419]/70 p-3 text-slate-300">
                    <span className="font-semibold text-sky-300">Tempo: </span>
                    {plan.timeAdvice}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Phase Accuracy + Error Patterns + Time Management */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-[#151b22] p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <TrendingUp className="h-4 w-4 text-emerald-400" />
            Precisione per fase
          </h3>
          {stats.analyzedCount === 0 ? (
            <p className="text-xs text-slate-400">Analizza alcune partite per vederla.</p>
          ) : (
            <div className="space-y-3">
              {[
                { label: 'Apertura', val: stats.phaseAvg.opening, color: 'bg-sky-500' },
                { label: 'Mediogioco', val: stats.phaseAvg.middlegame, color: 'bg-emerald-500' },
                { label: 'Finale', val: stats.phaseAvg.endgame, color: 'bg-amber-500' },
              ].map((item) => (
                <div key={item.label}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-medium text-slate-200">{item.label}</span>
                    <span className="font-mono font-bold text-white">
                      {item.val != null ? `${item.val}%` : 'N/D'}
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-800">
                    <div className={`h-full rounded-full ${item.color} transition-all`} style={{ width: `${item.val ?? 0}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#151b22] p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <AlertTriangle className="h-4 w-4 text-orange-400" />
            Errori per fase
          </h3>
          {stats.analyzedCount === 0 ? (
            <p className="text-xs text-slate-400">Analizza alcune partite per vederli.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-[#0f1419] p-2.5">
                <div className="text-slate-400">Apertura</div>
                <div className="font-mono text-lg font-bold text-sky-400">{stats.errorPatterns.opening}</div>
              </div>
              <div className="rounded-lg bg-[#0f1419] p-2.5">
                <div className="text-slate-400">Mediogioco</div>
                <div className="font-mono text-lg font-bold text-orange-400">{stats.errorPatterns.middlegame}</div>
              </div>
              <div className="rounded-lg bg-[#0f1419] p-2.5">
                <div className="text-slate-400">Finali</div>
                <div className="font-mono text-lg font-bold text-amber-400">{stats.errorPatterns.endgame}</div>
              </div>
              <div className="rounded-lg bg-[#0f1419] p-2.5">
                <div className="text-slate-400">Time Trouble</div>
                <div className="font-mono text-lg font-bold text-red-400">{stats.errorPatterns.timeTrouble}</div>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#151b22] p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <Clock className="h-4 w-4 text-sky-400" />
            Gestione del tempo
          </h3>
          {stats.analyzedCount === 0 ? (
            <p className="text-xs text-slate-400">Analizza partite con orologio per vederla.</p>
          ) : (
            <div className="space-y-3">
              {stats.timeBuckets.map((b) => {
                const rate = b.moves ? Math.round((b.errors / b.moves) * 100) : 0;
                return (
                  <div key={b.label}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="font-medium text-slate-200">{b.label}</span>
                      <span className="font-mono text-slate-300">
                        <strong className={rate >= 20 ? 'text-red-400' : 'text-emerald-400'}>{rate}%</strong> ({b.errors}/{b.moves})
                      </span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full ${rate >= 20 ? 'bg-red-500' : rate >= 12 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                        style={{ width: `${Math.min(100, rate * 2)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Opening Repertoire Table */}
      <div className="rounded-2xl border border-slate-800 bg-[#151b22] p-4">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
          <BookOpen className="h-4 w-4 text-amber-400" />
          Repertorio aperture più giocate
        </h3>
        {stats.openings.length === 0 ? (
          <p className="text-xs text-slate-400">Nessun dato sulle aperture ancora disponibile.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-3 font-semibold">Apertura</th>
                  <th className="px-2 py-2 font-semibold">Colore</th>
                  <th className="px-2 py-2 font-semibold">Partite</th>
                  <th className="px-2 py-2 font-semibold">V / P / S</th>
                  <th className="px-2 py-2 font-semibold">Winrate</th>
                  <th className="py-2 pl-2 text-right font-semibold">Precisione</th>
                </tr>
              </thead>
              <tbody>
                {stats.openings.map((o, i) => (
                  <tr key={i} className="border-b border-slate-800/50 last:border-0">
                    <td className="max-w-[280px] truncate py-2 pr-3 font-medium text-white">{o.name}</td>
                    <td className="px-2 py-2">
                      <span
                        className={`inline-block h-3 w-3 rounded-sm border ${
                          o.color === 'white' ? 'border-slate-400 bg-white' : 'border-slate-500 bg-[#1a1f24]'
                        }`}
                      />
                    </td>
                    <td className="px-2 py-2 font-mono text-slate-300">{o.total}</td>
                    <td className="px-2 py-2 font-mono text-slate-400">
                      <span className="text-emerald-400">{o.wins}</span> / {o.draws} /{' '}
                      <span className="text-red-400">{o.losses}</span>
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full ${
                              o.winRate >= 55 ? 'bg-emerald-500' : o.winRate >= 40 ? 'bg-amber-500' : 'bg-red-500'
                            }`}
                            style={{ width: `${o.winRate}%` }}
                          />
                        </div>
                        <span className="font-mono text-slate-200">{o.winRate}%</span>
                      </div>
                    </td>
                    <td className="py-2 pl-2 text-right font-mono font-semibold text-emerald-300">
                      {o.avgAcc != null ? `${o.avgAcc}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {analyses.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-[#151b22] p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <BarChart3 className="h-4 w-4 text-emerald-400" />
            Storico partite analizzate ({analyses.length})
          </h3>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {analyses.slice(0, 9).map((a) => {
              const acc = a.userColor === 'white' ? a.whiteAccuracy : a.blackAccuracy;
              return (
                <button
                  key={a.gameId}
                  type="button"
                  onClick={() => onOpenAnalysis(a)}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0f1419] px-3 py-2.5 text-left transition hover:border-emerald-500/40"
                >
                  <div className="min-w-0 pr-2">
                    <div className="truncate text-xs font-semibold text-white">vs {a.opponentUsername}</div>
                    <div className="truncate text-[11px] text-slate-400">{a.openingName}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-mono text-sm font-bold text-emerald-400">{Math.round(acc)}%</div>
                    {a.estimatedElo?.[a.userColor] && (
                      <div className="font-mono text-[10px] text-amber-300">{a.estimatedElo[a.userColor]} Elo</div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
