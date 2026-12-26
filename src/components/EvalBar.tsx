import React from 'react';
import type { EngineEval } from '../types/chess';
import { evalToWhiteWinPct, formatEvalLabel } from '../engine/accuracy';

interface EvalBarProps {
  evaluation: Pick<EngineEval, 'cp' | 'mate'> | null;
  flipped?: boolean;
  className?: string;
}

export const EvalBar: React.FC<EvalBarProps> = ({ evaluation, flipped = false, className = '' }) => {
  const whitePct = evaluation ? evalToWhiteWinPct(evaluation) : 50;
  const label = formatEvalLabel(evaluation);
  const whiteWinning = whitePct >= 50;

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden rounded-md border border-slate-700/70 bg-[#1e242b] select-none ${className}`}
      style={{ width: '30px', minWidth: '30px' }}
      title={`Valutazione Stockfish: ${label}`}
    >
      {/* Black fill from top (or bottom if flipped) */}
      <div
        className="absolute inset-x-0 bg-[#f0f2f5] transition-all duration-300 ease-out"
        style={
          flipped
            ? { top: 0, height: `${whitePct}%` }
            : { bottom: 0, height: `${whitePct}%` }
        }
      />

      {/* Midline */}
      <div className="absolute inset-x-0 top-1/2 h-[1px] bg-slate-500/50 z-10" />

      {/* Score text */}
      <div
        className={`relative z-20 w-full text-center font-mono text-[10px] font-bold leading-none py-1.5 ${
          whiteWinning
            ? flipped
              ? 'text-[#1b2026]'
              : 'text-[#e2e8f0] opacity-0'
            : flipped
              ? 'text-[#e2e8f0] opacity-0'
              : 'text-[#f8fafc]'
        }`}
      >
        {label}
      </div>
      <div
        className={`relative z-20 w-full text-center font-mono text-[10px] font-bold leading-none py-1.5 ${
          whiteWinning
            ? flipped
              ? 'text-[#1b2026] opacity-0'
              : 'text-[#1b2026]'
            : flipped
              ? 'text-[#f8fafc]'
              : 'text-[#1b2026] opacity-0'
        }`}
      >
        {label}
      </div>
    </div>
  );
};
