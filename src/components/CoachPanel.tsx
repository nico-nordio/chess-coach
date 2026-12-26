import React, { useState } from 'react';
import {
  Sparkles,
  Send,
  Loader2,
  CheckCircle2,
  Target,
  MessageSquare,
  List,
  Radar,
} from 'lucide-react';
import type { CoachReview, GameAnalysis, MoveAnalysis, NotationLang } from '../types/chess';
import { CLASSIFICATION_META, formatEvalLabel } from '../engine/accuracy';
import { TACTICAL_TAG_META } from '../engine/tacticsDetector';
import { formatSan, formatPvSan } from '../utils/notation';

interface CoachPanelProps {
  analysis: GameAnalysis;
  currentMove: MoveAnalysis | null;
  currentPly: number;
  notationLang: NotationLang;
  generatingReview: boolean;
  generatingAllMoves: boolean;
  onGenerateReview: () => void;
  onGenerateAllMoves: () => void;
  onAskMove: (move: MoveAnalysis, question?: string) => Promise<string>;
}

export const CoachPanel: React.FC<CoachPanelProps> = ({
  analysis,
  currentMove,
  currentPly,
  notationLang,
  generatingReview,
  generatingAllMoves,
  onGenerateReview,
  onGenerateAllMoves,
  onAskMove,
}) => {
  const [question, setQuestion] = useState('');
  const [moveAnswer, setMoveAnswer] = useState<{ ply: number; text: string; question?: string } | null>(null);
  const [asking, setAsking] = useState(false);

  const review: CoachReview | null | undefined = analysis.coachReview;
  const meta = currentMove ? CLASSIFICATION_META[currentMove.classification] : null;
  const tacticMeta = currentMove?.tacticalTag ? TACTICAL_TAG_META[currentMove.tacticalTag] : null;
  const storedComment = currentMove && review?.moveComments?.[String(currentMove.ply)];
  const activeAnswer = moveAnswer && currentMove && moveAnswer.ply === currentMove.ply ? moveAnswer : null;

  const handleExplain = async (customQ?: string) => {
    if (!currentMove || asking) return;
    setAsking(true);
    try {
      const answer = await onAskMove(currentMove, customQ);
      setMoveAnswer({ ply: currentMove.ply, text: answer, question: customQ });
      if (customQ) setQuestion('');
    } finally {
      setAsking(false);
    }
  };

  const commentedCount = review?.moveComments ? Object.keys(review.moveComments).length : 0;

  return (
    <div className="rounded-xl border border-slate-800 bg-[#151b22] p-3.5 shadow-lg">
      {/* Header */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold leading-tight text-white">Coach AI</h3>
            <p className="text-[11px] text-slate-400">
              {review?.source === 'gemini'
                ? `Gemini (${review.model || 'Flash'}) • ${commentedCount}/${analysis.moves.length} mosse`
                : 'Stockfish + Gemini'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={onGenerateReview}
            disabled={generatingReview || generatingAllMoves}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
          >
            {generatingReview ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Sparkles className="h-3 w-3" />
            )}
            {review?.source === 'gemini' ? 'Rigenera' : 'Momenti chiave'}
          </button>
          <button
            type="button"
            onClick={onGenerateAllMoves}
            disabled={generatingReview || generatingAllMoves}
            className="inline-flex items-center gap-1 rounded-lg border border-teal-500/40 bg-teal-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-teal-300 transition hover:bg-teal-600 hover:text-white disabled:opacity-50"
          >
            {generatingAllMoves ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <List className="h-3 w-3" />
            )}
            {review?.hasAllMoves ? 'Tutte (OK)' : 'Tutte le mosse'}
          </button>
        </div>
      </div>

      {/* Move 0: Overview summary */}
      {currentPly === 0 || !currentMove ? (
        <div className="space-y-2.5 text-sm">
          {review?.summary ? (
            <>
              <p className="leading-relaxed text-slate-200">{review.summary}</p>
              {review.strengths?.length > 0 && (
                <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-2.5">
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Punti di forza
                  </div>
                  <ul className="space-y-1 text-xs text-emerald-100/90">
                    {review.strengths.map((s, i) => (
                      <li key={i}>• {s}</li>
                    ))}
                  </ul>
                </div>
              )}
              {review.improvements?.length > 0 && (
                <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-2.5">
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                    <Target className="h-3.5 w-3.5" />
                    Dove migliorare
                  </div>
                  <ul className="space-y-1 text-xs text-amber-100/90">
                    {review.improvements.map((s, i) => (
                      <li key={i}>• {s}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <p className="text-xs leading-relaxed text-slate-400">
              Scorri le mosse per vedere la valutazione Stockfish oppure premi{' '}
              <span className="font-semibold text-emerald-400">Momenti chiave</span> o{' '}
              <span className="font-semibold text-teal-300">Tutte le mosse</span> per il commento
              completo in italiano del Coach Gemini.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0f1419] px-3 py-2">
            <div className="flex items-center gap-2">
              {meta && (
                <span
                  className="inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-extrabold text-white"
                  style={{ backgroundColor: meta.color }}
                >
                  {meta.symbol}
                </span>
              )}
              <div>
                <div className="text-sm font-bold text-white">
                  {currentMove.moveNumber}
                  {currentMove.color === 'w' ? '.' : '...'} {formatSan(currentMove.san, notationLang)}{' '}
                  <span className={`text-xs font-semibold ${meta?.text || 'text-slate-300'}`}>
                    {meta?.label}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-slate-400">
                  {formatEvalLabel(currentMove.evalBefore)} → {formatEvalLabel(currentMove.evalAfter)}
                  {currentMove.bestMoveSan && currentMove.bestMoveSan !== currentMove.san && (
                    <span className="ml-2 text-emerald-400">
                      Migliore: {formatSan(currentMove.bestMoveSan, notationLang)}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
              {Math.round(currentMove.accuracy)}%
            </span>
          </div>

          {/* Blunder Radar tactical badge */}
          {tacticMeta && (
            <div className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] ${tacticMeta.bg}`}>
              <Radar className="h-3.5 w-3.5 shrink-0" />
              <span className="font-bold">{tacticMeta.label}</span>
              {currentMove.tacticalDetail && (
                <span className="truncate opacity-85">• {currentMove.tacticalDetail}</span>
              )}
            </div>
          )}

          {activeAnswer ? (
            <div className="rounded-lg border border-sky-500/25 bg-sky-500/10 p-2.5 text-xs leading-relaxed text-slate-100">
              {activeAnswer.question && (
                <div className="mb-1 text-[11px] font-semibold text-sky-300">
                  Tu: {activeAnswer.question}
                </div>
              )}
              {activeAnswer.text}
            </div>
          ) : storedComment ? (
            <p className="text-xs leading-relaxed text-slate-200">{storedComment}</p>
          ) : (
            <p className="text-xs leading-relaxed text-slate-300">
              {currentMove.classification === 'best' ||
              currentMove.classification === 'great' ||
              currentMove.classification === 'brilliant'
                ? `${meta?.label}! Hai trovato la linea migliore indicata da Stockfish.`
                : currentMove.bestMoveSan && currentMove.bestMoveSan !== currentMove.san
                  ? `Stockfish preferiva ${formatSan(currentMove.bestMoveSan, notationLang)}${
                      currentMove.pvSan
                        ? ` (${formatPvSan(currentMove.pvSan.split(' ').slice(0, 5).join(' '), notationLang)})`
                        : ''
                    }.`
                  : 'Mossa solida nella posizione.'}
            </p>
          )}

          <div className="flex items-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => handleExplain()}
              disabled={asking}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-white disabled:opacity-50"
            >
              {asking ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <MessageSquare className="h-3 w-3 text-emerald-400" />
              )}
              Spiega e salva
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (question.trim()) handleExplain(question.trim());
              }}
              className="flex flex-1 items-center gap-1"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Chiedi al Coach..."
                className="w-full rounded-lg border border-slate-700 bg-[#0f1419] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={asking || !question.trim()}
                className="rounded-lg bg-slate-700 p-1.5 text-white transition hover:bg-emerald-600 disabled:opacity-40"
                title="Invia domanda"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
