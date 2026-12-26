import React, { useMemo, useState } from 'react';
import {
  Search,
  RefreshCw,
  Zap,
  Clock,
  Flame,
  Sparkles,
  ExternalLink,
  CheckCircle2,
  Play,
  Loader2,
  AlertCircle,
  Upload,
  X,
  Layers,
  Swords,
} from 'lucide-react';
import type { GameRecord, PlayerProfile, UserColor } from '../types/chess';

interface GamesViewProps {
  username: string;
  profile: PlayerProfile | null;
  games: GameRecord[];
  loading: boolean;
  error: string | null;
  analyzingGameId: string | null;
  analyzeProgress: { current: number; total: number; message: string } | null;
  batchStatus: { current: number; total: number } | null;
  autoCoachReview: boolean;
  onToggleAutoCoach: (val: boolean) => void;
  onChangeUsername: (username: string) => void;
  onRefresh: () => void;
  onAnalyzeGame: (game: GameRecord) => void;
  onBatchAnalyze: (gamesToRun: GameRecord[]) => void;
  onCancelBatch: () => void;
  onImportPgn: (payload: {
    pgn: string;
    userColor: UserColor;
    openingName?: string;
    opponentUsername?: string;
  }) => Promise<void>;
  onOpenGame: (game: GameRecord) => void;
}

function formatDate(iso: string) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('it-IT', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

function timeClassIcon(tc: string) {
  switch (tc) {
    case 'bullet':
      return <Flame className="h-3.5 w-3.5 text-amber-400" />;
    case 'blitz':
      return <Zap className="h-3.5 w-3.5 text-yellow-400" />;
    default:
      return <Clock className="h-3.5 w-3.5 text-emerald-400" />;
  }
}

export const GamesView: React.FC<GamesViewProps> = ({
  username,
  profile,
  games,
  loading,
  error,
  analyzingGameId,
  analyzeProgress,
  batchStatus,
  autoCoachReview,
  onToggleAutoCoach,
  onChangeUsername,
  onRefresh,
  onAnalyzeGame,
  onBatchAnalyze,
  onCancelBatch,
  onImportPgn,
  onOpenGame,
}) => {
  const [inputUser, setInputUser] = useState(username);
  const [timeFilter, setTimeFilter] = useState<string>('all');
  const [resultFilter, setResultFilter] = useState<string>('all');
  const [colorFilter, setColorFilter] = useState<string>('all');
  const [query, setQuery] = useState('');

  // Import PGN modal state
  const [showImport, setShowImport] = useState(false);
  const [pgnText, setPgnText] = useState('');
  const [pgnColor, setPgnColor] = useState<UserColor>('white');
  const [pgnOpponent, setPgnOpponent] = useState('');
  const [pgnError, setPgnError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const filteredGames = useMemo(() => {
    return games.filter((g) => {
      if (timeFilter !== 'all' && g.timeClass !== timeFilter) return false;
      if (resultFilter !== 'all' && g.userResult !== resultFilter) return false;
      if (colorFilter !== 'all' && g.userColor !== colorFilter) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const hay = `${g.opponentUsername} ${g.openingName} ${g.eco}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [games, timeFilter, resultFilter, colorFilter, query]);

  const unanalyzedTop5 = useMemo(
    () => games.filter((g) => !g.analyzed).slice(0, 5),
    [games]
  );

  const handleSubmitUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputUser.trim()) {
      onChangeUsername(inputUser.trim());
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pgnText.trim()) return;
    setImporting(true);
    setPgnError(null);
    try {
      await onImportPgn({
        pgn: pgnText.trim(),
        userColor: pgnColor,
        opponentUsername: pgnOpponent.trim() || undefined,
      });
      setPgnText('');
      setPgnOpponent('');
      setShowImport(false);
    } catch (err) {
      setPgnError(err instanceof Error ? err.message : 'PGN non valido');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top username & profile bar */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-[#151b22] p-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              {profile?.avatar ? (
                <img
                  src={profile.avatar}
                  alt={profile.username}
                  className="h-14 w-14 rounded-xl border border-slate-700 object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-xl font-extrabold text-white">
                  {username.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-bold text-white">{profile?.username || username}</h2>
                  {profile?.url && (
                    <a
                      href={profile.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-slate-400 transition hover:text-emerald-400"
                      title="Apri su Chess.com"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  {games.length} partite caricate •{' '}
                  {games.filter((g) => g.analyzed).length} analizzate localmente
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              {[
                { label: 'Rapid', stat: profile?.stats?.rapid, icon: <Clock className="h-3.5 w-3.5 text-emerald-400" /> },
                { label: 'Blitz', stat: profile?.stats?.blitz, icon: <Zap className="h-3.5 w-3.5 text-yellow-400" /> },
                { label: 'Bullet', stat: profile?.stats?.bullet, icon: <Flame className="h-3.5 w-3.5 text-amber-400" /> },
              ].map((item) => (
                <div
                  key={item.label}
                  className="min-w-[82px] rounded-xl border border-slate-800 bg-[#0f1419] px-3 py-2 text-center"
                >
                  <div className="flex items-center justify-center gap-1 text-[11px] font-medium text-slate-400">
                    {item.icon}
                    {item.label}
                  </div>
                  <div className="font-mono text-base font-bold text-white">
                    {item.stat?.last?.rating ?? '—'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Search username form */}
        <div className="flex flex-col justify-center rounded-2xl border border-slate-800 bg-[#151b22] p-4">
          <label className="mb-1.5 text-xs font-semibold text-slate-400">
            Account Chess.com
          </label>
          <form onSubmit={handleSubmitUser} className="flex gap-2">
            <input
              type="text"
              value={inputUser}
              onChange={(e) => setInputUser(e.target.value)}
              placeholder="Username Chess.com"
              className="w-full rounded-xl border border-slate-700 bg-[#0f1419] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="shrink-0 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
            >
              Carica
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="shrink-0 rounded-xl border border-slate-700 bg-slate-800 px-2.5 py-2 text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
              title="Aggiorna partite da Chess.com"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </form>
        </div>
      </div>

      {/* Action Toolbar: Batch Analyze + Import PGN + Auto Coach toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#151b22] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onBatchAnalyze(unanalyzedTop5)}
            disabled={Boolean(analyzingGameId) || unanalyzedTop5.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-600 hover:text-white disabled:opacity-40"
          >
            <Layers className="h-3.5 w-3.5" />
            Analizza ultime {unanalyzedTop5.length || 5}
          </button>
          <button
            type="button"
            onClick={() => setShowImport(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
          >
            <Upload className="h-3.5 w-3.5 text-sky-400" />
            Importa PGN
          </button>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300 select-none">
          <input
            type="checkbox"
            checked={autoCoachReview}
            onChange={(e) => onToggleAutoCoach(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-emerald-500"
          />
          <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
          Commento AI automatico dopo l'analisi
        </label>
      </div>

      {/* Live analysis progress banner */}
      {analyzingGameId && analyzeProgress && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-semibold text-emerald-300">
            <span className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              {batchStatus ? `[Partita ${batchStatus.current}/${batchStatus.total}] ` : ''}
              Stockfish: {analyzeProgress.message}
            </span>
            <div className="flex items-center gap-3">
              <span className="font-mono">
                {Math.round((analyzeProgress.current / Math.max(analyzeProgress.total, 1)) * 100)}%
              </span>
              {batchStatus && (
                <button
                  type="button"
                  onClick={onCancelBatch}
                  className="rounded border border-red-400/50 bg-red-500/20 px-2 py-0.5 text-[11px] font-semibold text-red-200 hover:bg-red-500/30"
                >
                  Annulla
                </button>
              )}
            </div>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-200"
              style={{
                width: `${(analyzeProgress.current / Math.max(analyzeProgress.total, 1)) * 100}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Error alert */}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-sm text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-800 bg-[#151b22] p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cerca avversario o apertura..."
            className="w-full rounded-lg border border-slate-700 bg-[#0f1419] py-1.5 pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <select
          value={timeFilter}
          onChange={(e) => setTimeFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-[#0f1419] px-2.5 py-1.5 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
        >
          <option value="all">Tutte le cadenze</option>
          <option value="rapid">Rapid</option>
          <option value="blitz">Blitz</option>
          <option value="bullet">Bullet</option>
          <option value="daily">Daily</option>
        </select>

        <select
          value={resultFilter}
          onChange={(e) => setResultFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-[#0f1419] px-2.5 py-1.5 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
        >
          <option value="all">Tutti i risultati</option>
          <option value="win">Vittorie</option>
          <option value="loss">Sconfitte</option>
          <option value="draw">Patte</option>
        </select>

        <select
          value={colorFilter}
          onChange={(e) => setColorFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-[#0f1419] px-2.5 py-1.5 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
        >
          <option value="all">Bianco e Nero</option>
          <option value="white">Come Bianco</option>
          <option value="black">Come Nero</option>
        </select>
      </div>

      {/* Games list */}
      {loading && games.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-[#151b22] py-16 text-slate-400">
          <Loader2 className="mb-3 h-7 w-7 animate-spin text-emerald-400" />
          <p className="text-sm">Caricamento partite da Chess.com...</p>
        </div>
      ) : filteredGames.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#151b22] py-12 text-center text-sm text-slate-400">
          Nessuna partita trovata con questi filtri.
        </div>
      ) : (
        <div className="space-y-2">
          {filteredGames.map((game) => {
            const isAnalyzing = analyzingGameId === game.id;
            const acc = game.analysisSummary?.userAccuracy;
            const resultBadge =
              game.userResult === 'win'
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : game.userResult === 'loss'
                  ? 'bg-red-500/20 text-red-300 border-red-500/40'
                  : 'bg-slate-500/20 text-slate-300 border-slate-500/40';
            const resultLabel =
              game.userResult === 'win' ? 'Vittoria' : game.userResult === 'loss' ? 'Sconfitta' : 'Patta';

            return (
              <div
                key={game.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#151b22] px-4 py-3 transition hover:border-slate-700 hover:bg-[#19212a]"
              >
                <div className="flex min-w-[240px] flex-1 items-center gap-3">
                  <div className="flex flex-col items-center gap-1">
                    {timeClassIcon(game.timeClass)}
                    <span
                      className={`h-3.5 w-3.5 rounded-sm border ${
                        game.userColor === 'white'
                          ? 'border-slate-400 bg-white'
                          : 'border-slate-500 bg-[#1a1f24]'
                      }`}
                      title={`Hai giocato col ${game.userColor === 'white' ? 'Bianco' : 'Nero'}`}
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold text-white">
                        vs {game.opponentUsername}
                      </span>
                      {game.opponentRating > 0 && (
                        <span className="font-mono text-xs text-slate-400">
                          ({game.opponentRating})
                        </span>
                      )}
                      <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${resultBadge}`}>
                        {resultLabel}
                      </span>
                      {game.source === 'pgn' && (
                        <span className="rounded-md border border-sky-500/30 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                          PGN
                        </span>
                      )}
                      {game.source === 'sparring' && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-purple-500/30 bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-purple-300">
                          <Swords className="h-3 w-3" />
                          Sparring
                        </span>
                      )}
                      {game.analysisSummary?.hasCoachReview && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-teal-500/30 bg-teal-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-teal-300">
                          <Sparkles className="h-3 w-3" />
                          Coach
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="truncate max-w-[340px]">{game.openingName}</span>
                      <span>•</span>
                      <span className="uppercase">{game.timeClass}</span>
                      <span>•</span>
                      <span>{formatDate(game.date)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {game.analyzed && typeof acc === 'number' ? (
                    <div className="text-right">
                      <div className="font-mono text-sm font-bold text-emerald-400">
                        {Math.round(acc)}%
                      </div>
                      <div className="text-[10px] text-slate-400">Precisione</div>
                    </div>
                  ) : game.chessComAccuracy ? (
                    <div className="text-right" title="Precisione già presente su Chess.com">
                      <div className="font-mono text-sm font-bold text-sky-400">
                        {Math.round(
                          (game.userColor === 'white'
                            ? game.chessComAccuracy.white
                            : game.chessComAccuracy.black) || 0
                        )}
                        %
                      </div>
                      <div className="text-[10px] text-slate-500">Chess.com</div>
                    </div>
                  ) : null}

                  {game.analyzed ? (
                    <button
                      type="button"
                      onClick={() => onOpenGame(game)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Apri Review
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onAnalyzeGame(game)}
                      disabled={Boolean(analyzingGameId)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-600 hover:text-white disabled:opacity-50"
                    >
                      {isAnalyzing ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Analisi...
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          Analizza
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Import PGN Modal */}
      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#151b22] p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Importa partita da PGN</h3>
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleImportSubmit} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Incolla il testo PGN
                </label>
                <textarea
                  value={pgnText}
                  onChange={(e) => setPgnText(e.target.value)}
                  rows={7}
                  placeholder="[Event ...]&#10;1. e4 e5 2. Nf3 Nc6 ..."
                  className="w-full rounded-xl border border-slate-700 bg-[#0f1419] p-3 font-mono text-xs text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Il tuo colore
                  </label>
                  <select
                    value={pgnColor}
                    onChange={(e) => setPgnColor(e.target.value as UserColor)}
                    className="w-full rounded-lg border border-slate-700 bg-[#0f1419] px-3 py-2 text-xs text-white"
                  >
                    <option value="white">Bianco</option>
                    <option value="black">Nero</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Avversario (opzionale)
                  </label>
                  <input
                    type="text"
                    value={pgnOpponent}
                    onChange={(e) => setPgnOpponent(e.target.value)}
                    placeholder="Es. Amico / Lichess"
                    className="w-full rounded-lg border border-slate-700 bg-[#0f1419] px-3 py-2 text-xs text-white placeholder:text-slate-500"
                  />
                </div>
              </div>
              {pgnError && (
                <p className="text-xs text-red-400">{pgnError}</p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowImport(false)}
                  className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={importing || !pgnText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Importa partita
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
