import React, { useMemo, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import type { BoardTheme, MoveClassification } from '../types/chess';
import { CLASSIFICATION_META } from '../engine/accuracy';
import { ChessPiece } from './ChessPieces';

export interface BoardArrow {
  from: string;
  to: string;
  color?: string;
}

export interface BoardBadge {
  square: string;
  classification: MoveClassification;
}

interface ChessBoardProps {
  fen: string;
  flipped?: boolean;
  interactive?: boolean;
  lastMove?: { from: string; to: string } | null;
  arrows?: BoardArrow[];
  badge?: BoardBadge | null;
  highlightSquares?: Record<string, string>;
  theme?: BoardTheme;
  onMove?: (from: string, to: string, promotion?: string) => boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

const BOARD_PALETTES: Record<BoardTheme, { light: string; dark: string }> = {
  classic: { light: '#ebecd0', dark: '#739552' },
  wood: { light: '#f0d9b5', dark: '#b58863' },
  slate: { light: '#cbd5e1', dark: '#475569' },
  ocean: { light: '#dee3e6', dark: '#5e88a6' },
};

function squareToGrid(square: string, flipped: boolean): { col: number; row: number } {
  const fileIdx = FILES.indexOf(square[0]);
  const rankIdx = RANKS.indexOf(square[1]);
  if (flipped) {
    return { col: 7 - fileIdx, row: 7 - rankIdx };
  }
  return { col: fileIdx, row: rankIdx };
}

function parseBoard(fen: string): Map<string, string> {
  const map = new Map<string, string>();
  const placement = fen.split(' ')[0] || '';
  const rows = placement.split('/');
  for (let r = 0; r < 8; r++) {
    const rowStr = rows[r] || '';
    let c = 0;
    for (const ch of rowStr) {
      if (ch >= '1' && ch <= '8') {
        c += Number(ch);
      } else {
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        const piece = `${color}${ch.toUpperCase()}`;
        const sq = `${FILES[c]}${RANKS[r]}`;
        map.set(sq, piece);
        c += 1;
      }
    }
  }
  return map;
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  flipped = false,
  interactive = true,
  lastMove = null,
  arrows = [],
  badge = null,
  highlightSquares = {},
  theme = 'classic',
  onMove,
}) => {
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [dragFrom, setDragFrom] = useState<string | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: string; to: string; color: 'w' | 'b' } | null>(null);

  // User right-click drawings (arrows & square highlights)
  const [rightStartSq, setRightStartSq] = useState<string | null>(null);
  const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
  const [userHighlights, setUserHighlights] = useState<Record<string, string>>({});

  const pieces = useMemo(() => parseBoard(fen), [fen]);

  const chessInstance = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const legalTargets = useMemo(() => {
    if (!interactive || !selectedSquare) return new Map<string, boolean>();
    const moves = chessInstance.moves({ square: selectedSquare as Square, verbose: true });
    const map = new Map<string, boolean>();
    for (const m of moves) {
      map.set(m.to, Boolean(m.captured));
    }
    return map;
  }, [chessInstance, interactive, selectedSquare]);

  const palette = BOARD_PALETTES[theme] || BOARD_PALETTES.classic;
  const lightColor = palette.light;
  const darkColor = palette.dark;
  const coordOnLight = palette.dark;
  const coordOnDark = palette.light;

  const clearUserDrawings = () => {
    if (userArrows.length > 0) setUserArrows([]);
    if (Object.keys(userHighlights).length > 0) setUserHighlights({});
  };

  const attemptMove = (from: string, to: string) => {
    if (!interactive || !onMove || from === to) return false;
    const moves = chessInstance.moves({ square: from as Square, verbose: true });
    const matching = moves.filter((m) => m.to === to);
    if (matching.length === 0) return false;

    const isPromotion = matching.some((m) => Boolean(m.promotion));
    if (isPromotion) {
      const piece = pieces.get(from);
      setPendingPromo({ from, to, color: piece?.[0] === 'b' ? 'b' : 'w' });
      setSelectedSquare(null);
      return true;
    }

    const ok = onMove(from, to);
    setSelectedSquare(null);
    return ok;
  };

  const handleSquareClick = (sq: string) => {
    clearUserDrawings();
    if (!interactive) return;
    if (selectedSquare && legalTargets.has(sq)) {
      attemptMove(selectedSquare, sq);
      return;
    }
    const piece = pieces.get(sq);
    if (piece && piece[0] === chessInstance.turn()) {
      setSelectedSquare(selectedSquare === sq ? null : sq);
    } else {
      setSelectedSquare(null);
    }
  };

  const handleMouseDown = (sq: string, e: React.MouseEvent) => {
    if (e.button === 2) {
      setRightStartSq(sq);
    }
  };

  const handleMouseUp = (sq: string, e: React.MouseEvent) => {
    if (e.button !== 2 || !rightStartSq) return;
    const from = rightStartSq;
    setRightStartSq(null);

    if (from === sq) {
      // Toggle colored highlight on square
      const color = e.shiftKey
        ? 'rgba(16, 185, 129, 0.55)'
        : e.altKey
          ? 'rgba(245, 158, 11, 0.55)'
          : 'rgba(239, 68, 68, 0.5)';
      setUserHighlights((prev) => {
        const next = { ...prev };
        if (next[sq]) delete next[sq];
        else next[sq] = color;
        return next;
      });
    } else {
      // Toggle custom user arrow
      const color = e.shiftKey
        ? 'rgba(16, 185, 129, 0.85)'
        : e.altKey
          ? 'rgba(239, 68, 68, 0.85)'
          : 'rgba(249, 115, 22, 0.88)';
      setUserArrows((prev) => {
        const exists = prev.findIndex((a) => a.from === from && a.to === sq);
        if (exists !== -1) {
          return prev.filter((_, i) => i !== exists);
        }
        return [...prev, { from, to: sq, color }];
      });
    }
  };

  const handleDragStart = (sq: string, e: React.DragEvent) => {
    if (!interactive) {
      e.preventDefault();
      return;
    }
    const piece = pieces.get(sq);
    if (!piece || piece[0] !== chessInstance.turn()) {
      e.preventDefault();
      return;
    }
    clearUserDrawings();
    setDragFrom(sq);
    setSelectedSquare(sq);
    e.dataTransfer.setData('text/plain', sq);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDrop = (sq: string, e: React.DragEvent) => {
    e.preventDefault();
    const from = dragFrom || e.dataTransfer.getData('text/plain');
    setDragFrom(null);
    if (from && from !== sq) {
      attemptMove(from, sq);
    }
  };

  const displayRanks = flipped ? [...RANKS].reverse() : RANKS;
  const displayFiles = flipped ? [...FILES].reverse() : FILES;

  const badgeMeta = badge ? CLASSIFICATION_META[badge.classification] : null;
  const badgePos = badge ? squareToGrid(badge.square, flipped) : null;
  const combinedArrows = [...arrows, ...userArrows];

  return (
    <div
      className="relative aspect-square w-full select-none overflow-hidden rounded-lg border border-slate-700/80 shadow-2xl"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* 8x8 grid */}
      <div className="grid h-full w-full grid-cols-8 grid-rows-8">
        {displayRanks.map((rank, rIdx) =>
          displayFiles.map((file, cIdx) => {
            const sq = `${file}${rank}`;
            const fileIdx = FILES.indexOf(file);
            const rankIdx = RANKS.indexOf(rank);
            const isLight = (fileIdx + rankIdx) % 2 === 0;
            const piece = pieces.get(sq);
            const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
            const isSelected = selectedSquare === sq;
            const isLegal = legalTargets.has(sq);
            const isCapture = legalTargets.get(sq) === true;
            const customHighlight = userHighlights[sq] || highlightSquares[sq];
            const isKingInCheck =
              piece &&
              piece[1] === 'K' &&
              piece[0] === chessInstance.turn() &&
              chessInstance.inCheck();

            return (
              <div
                key={sq}
                className="relative flex items-center justify-center"
                style={{ backgroundColor: isLight ? lightColor : darkColor }}
                onClick={() => handleSquareClick(sq)}
                onMouseDown={(e) => handleMouseDown(sq, e)}
                onMouseUp={(e) => handleMouseUp(sq, e)}
                onDragOver={(e) => {
                  if (interactive) e.preventDefault();
                }}
                onDrop={(e) => handleDrop(sq, e)}
              >
                {isLast && (
                  <div
                    className="pointer-events-none absolute inset-0 transition-colors duration-150"
                    style={{ backgroundColor: 'rgba(246, 246, 105, 0.42)' }}
                  />
                )}

                {isSelected && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{ backgroundColor: 'rgba(56, 189, 248, 0.4)' }}
                  />
                )}

                {customHighlight && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{ backgroundColor: customHighlight }}
                  />
                )}

                {isKingInCheck && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(239,68,68,0.85) 15%, rgba(239,68,68,0.35) 55%, transparent 78%)',
                    }}
                  />
                )}

                {cIdx === 0 && (
                  <span
                    className="pointer-events-none absolute left-0.5 top-0.5 text-[10px] font-bold leading-none"
                    style={{ color: isLight ? coordOnLight : coordOnDark }}
                  >
                    {rank}
                  </span>
                )}

                {rIdx === 7 && (
                  <span
                    className="pointer-events-none absolute bottom-0.5 right-1 text-[10px] font-bold leading-none"
                    style={{ color: isLight ? coordOnLight : coordOnDark }}
                  >
                    {file}
                  </span>
                )}

                {isLegal && !isCapture && (
                  <div className="pointer-events-none absolute h-[28%] w-[28%] rounded-full bg-black/22" />
                )}
                {isLegal && isCapture && (
                  <div className="pointer-events-none absolute inset-[6%] rounded-full border-[5px] border-black/22" />
                )}

                {piece && (
                  <div
                    className={`relative z-10 h-[88%] w-[88%] transition-transform duration-150 ${
                      interactive && piece[0] === chessInstance.turn()
                        ? 'cursor-grab active:cursor-grabbing hover:scale-105'
                        : 'cursor-default'
                    }`}
                    draggable={interactive && piece[0] === chessInstance.turn()}
                    onDragStart={(e) => handleDragStart(sq, e)}
                    onDragEnd={() => setDragFrom(null)}
                  >
                    <ChessPiece piece={piece} />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* SVG Arrow overlay (engine + user right-click arrows) */}
      {combinedArrows.length > 0 && (
        <svg
          viewBox="0 0 800 800"
          className="pointer-events-none absolute inset-0 z-20 h-full w-full"
        >
          <defs>
            {combinedArrows.map((arrow, idx) => {
              const color = arrow.color || 'rgba(129, 182, 76, 0.88)';
              return (
                <marker
                  key={`m-${idx}`}
                  id={`arrow-head-${idx}`}
                  markerWidth="4.2"
                  markerHeight="4.2"
                  refX="2.4"
                  refY="2.1"
                  orient="auto"
                >
                  <polygon points="0 0, 4.2 2.1, 0 4.2" fill={color} />
                </marker>
              );
            })}
          </defs>
          {combinedArrows.map((arrow, idx) => {
            if (!arrow.from || !arrow.to || arrow.from === arrow.to) return null;
            const s = squareToGrid(arrow.from, flipped);
            const t = squareToGrid(arrow.to, flipped);
            const x1 = s.col * 100 + 50;
            const y1 = s.row * 100 + 50;
            const x2 = t.col * 100 + 50;
            const y2 = t.row * 100 + 50;
            const dx = x2 - x1;
            const dy = y2 - y1;
            const len = Math.hypot(dx, dy) || 1;
            const ux = dx / len;
            const uy = dy / len;
            const endX = x2 - ux * 24;
            const endY = y2 - uy * 24;
            const startX = x1 + ux * 16;
            const startY = y1 + uy * 16;
            const color = arrow.color || 'rgba(129, 182, 76, 0.88)';

            return (
              <line
                key={`a-${idx}`}
                x1={startX}
                y1={startY}
                x2={endX}
                y2={endY}
                stroke={color}
                strokeWidth="17"
                strokeLinecap="round"
                markerEnd={`url(#arrow-head-${idx})`}
              />
            );
          })}
        </svg>
      )}

      {/* Move classification badge */}
      {badge && badgeMeta && badgePos && (
        <div
          className="pointer-events-none absolute z-30 flex items-center justify-center rounded-full border-2 border-[#0f1419] font-extrabold text-white shadow-lg"
          style={{
            width: '8.2%',
            height: '8.2%',
            left: `${badgePos.col * 12.5 + 8.1}%`,
            top: `${badgePos.row * 12.5 - 1.2}%`,
            backgroundColor: badgeMeta.color,
            fontSize: badgeMeta.symbol.length > 1 ? 'clamp(8px, 1.1vw, 12px)' : 'clamp(9px, 1.2vw, 13px)',
          }}
          title={badgeMeta.label}
        >
          {badgeMeta.symbol === '📖' ? 'B' : badgeMeta.symbol}
        </div>
      )}

      {/* Pawn promotion picker */}
      {pendingPromo && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/55 backdrop-blur-[1px]">
          <div className="rounded-xl border border-slate-600 bg-[#1a222b] p-3 shadow-2xl">
            <p className="mb-2 text-center text-xs font-semibold text-slate-300">Scegli promozione</p>
            <div className="flex gap-2">
              {(['q', 'r', 'b', 'n'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    onMove?.(pendingPromo.from, pendingPromo.to, p);
                    setPendingPromo(null);
                  }}
                  className="h-14 w-14 rounded-lg border border-slate-600 bg-slate-800 p-1 transition hover:border-emerald-400 hover:bg-slate-700"
                >
                  <ChessPiece piece={`${pendingPromo.color}${p.toUpperCase()}`} />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromo(null)}
              className="mt-2 w-full rounded-md py-1 text-xs text-slate-400 hover:text-white"
            >
              Annulla
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
