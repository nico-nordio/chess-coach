import React, { useMemo } from 'react';
import { ChessPiece } from './ChessPieces';

interface MaterialBarProps {
  fen: string;
  side: 'white' | 'black';
}

const START_COUNTS: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const ORDER = ['q', 'r', 'b', 'n', 'p'] as const;

export const MaterialBar: React.FC<MaterialBarProps> = ({ fen, side }) => {
  const { captured, advantage } = useMemo(() => {
    const boardPart = (fen || '').split(' ')[0] || '';
    const white: Record<string, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 };
    const black: Record<string, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 };

    for (const ch of boardPart) {
      const lower = ch.toLowerCase();
      if (!(lower in START_COUNTS)) continue;
      if (ch === ch.toUpperCase()) white[lower]++;
      else black[lower]++;
    }

    const whiteScore = ORDER.reduce((s, p) => s + white[p] * VALUES[p], 0);
    const blackScore = ORDER.reduce((s, p) => s + black[p] * VALUES[p], 0);
    const adv = side === 'white' ? whiteScore - blackScore : blackScore - whiteScore;

    // Pieces captured BY `side` (missing from opponent)
    const opp = side === 'white' ? black : white;
    const capList: string[] = [];
    const oppColor = side === 'white' ? 'b' : 'w';
    for (const p of ORDER) {
      const missing = Math.max(0, START_COUNTS[p] - opp[p]);
      for (let i = 0; i < missing; i++) {
        capList.push(`${oppColor}${p.toUpperCase()}`);
      }
    }

    return { captured: capList, advantage: adv };
  }, [fen, side]);

  if (captured.length === 0 && advantage <= 0) return null;

  return (
    <div className="flex items-center gap-0.5">
      <div className="flex items-center -space-x-1.5">
        {captured.slice(0, 10).map((piece, idx) => (
          <div key={idx} className="h-4 w-4 shrink-0 opacity-90">
            <ChessPiece piece={piece} />
          </div>
        ))}
        {captured.length > 10 && (
          <span className="pl-2 text-[10px] text-slate-400">+{captured.length - 10}</span>
        )}
      </div>
      {advantage > 0 && (
        <span className="ml-1.5 font-mono text-[11px] font-bold text-slate-300">
          +{advantage}
        </span>
      )}
    </div>
  );
};
