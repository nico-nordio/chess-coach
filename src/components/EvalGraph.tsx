import React from 'react';
import type { EngineEval, MoveAnalysis } from '../types/chess';
import { CLASSIFICATION_META, evalToWhiteWinPct, formatEvalLabel } from '../engine/accuracy';

interface EvalGraphProps {
  startEval: EngineEval;
  moves: MoveAnalysis[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

export const EvalGraph: React.FC<EvalGraphProps> = ({
  startEval,
  moves,
  currentPly,
  onSelectPly,
}) => {
  const width = 400;
  const height = 84;
  const points = [
    { ply: 0, pct: evalToWhiteWinPct(startEval), label: formatEvalLabel(startEval), cls: null },
    ...moves.map((m) => ({
      ply: m.ply,
      pct: evalToWhiteWinPct(m.evalAfter),
      label: `${m.moveNumber}${m.color === 'w' ? '.' : '...'} ${m.san} (${formatEvalLabel(m.evalAfter)})`,
      cls: m.classification,
    })),
  ];

  const count = Math.max(points.length - 1, 1);
  const xOf = (i: number) => (i / count) * width;
  const yOf = (pct: number) => height - (Math.max(0, Math.min(100, pct)) / 100) * height;

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.pct).toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`;

  const cursorX = xOf(Math.min(currentPly, points.length - 1));

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const idx = Math.round(relX * count);
    onSelectPly(idx);
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-[#151b22] p-2.5">
      <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
        <span className="font-medium">Grafico Valutazione</span>
        <span className="font-mono">
          {points[Math.min(currentPly, points.length - 1)]?.label}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[74px] w-full cursor-pointer overflow-hidden rounded-md bg-[#20262e]"
        preserveAspectRatio="none"
        onClick={handleClick}
      >
        {/* Area under line (White advantage) */}
        <path d={areaPath} fill="#e9edf2" fillOpacity="0.88" />
        {/* Midline 0.0 */}
        <line
          x1="0"
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="#64748b"
          strokeWidth="0.8"
          strokeDasharray="3 3"
        />
        {/* Eval line */}
        <path d={linePath} fill="none" stroke="#10b981" strokeWidth="1.8" />
        {/* Key markers for blunders, mistakes, brilliant */}
        {points.map((p, i) => {
          if (!p.cls || !['blunder', 'mistake', 'brilliant', 'miss'].includes(p.cls)) return null;
          const color = CLASSIFICATION_META[p.cls].color;
          return (
            <circle
              key={p.ply}
              cx={xOf(i)}
              cy={yOf(p.pct)}
              r={p.cls === 'blunder' || p.cls === 'brilliant' ? 3.5 : 2.6}
              fill={color}
              stroke="#0f1419"
              strokeWidth="0.8"
            />
          );
        })}
        {/* Current ply cursor */}
        <line
          x1={cursorX}
          y1="0"
          x2={cursorX}
          y2={height}
          stroke="#38bdf8"
          strokeWidth="1.8"
        />
      </svg>
    </div>
  );
};
