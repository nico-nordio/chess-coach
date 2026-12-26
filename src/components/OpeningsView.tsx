import React, { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { RotateCcw, BookOpen, Target, ChevronLeft, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { BoardTheme, GameRecord, NotationLang, UserColor } from '../types/chess';
import { formatSan } from '../utils/notation';
import { playChessSound, soundForSan } from '../utils/sound';
import { ChessBoard } from './ChessBoard';

interface OpeningsViewProps {
  games: GameRecord[];
  boardTheme: BoardTheme;
  notationLang: NotationLang;
}

interface TreeNode {
  san: string;
  count: number;
  wins: number;
  draws: number;
  losses: number;
  children: Map<string, TreeNode>;
}

function buildOpeningTree(games: GameRecord[], color: UserColor): TreeNode {
  const root: TreeNode = { san: '', count: 0, wins: 0, draws: 0, losses: 0, children: new Map() };
  for (const g of games) {
    if (g.userColor !== color || !g.pgn) continue;
    try {
      const c = new Chess();
      c.loadPgn(g.pgn);
      const history = c.history().slice(0, 14);
      if (history.length === 0) continue;

      let node = root;
      node.count += 1;
      if (g.userResult === 'win') node.wins += 1;
      else if (g.userResult === 'draw') node.draws += 1;
      else node.losses += 1;

      for (const san of history) {
        let child = node.children.get(san);
        if (!child) {
          child = { san, count: 0, wins: 0, draws: 0, losses: 0, children: new Map() };
          node.children.set(san, child);
        }
        child.count += 1;
        if (g.userResult === 'win') child.wins += 1;
        else if (g.userResult === 'draw') child.draws += 1;
        else child.losses += 1;
        node = child;
      }
    } catch {
      // skip invalid PGN
    }
  }
  return root;
}

export const OpeningsView: React.FC<OpeningsViewProps> = ({
  games,
  boardTheme,
  notationLang,
}) => {
  const [color, setColor] = useState<UserColor>('white');
  const [moveLine, setMoveLine] = useState<string[]>([]);
  const [mode, setMode] = useState<'explore' | 'train'>('explore');
  const [trainerMsg, setTrainerMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [trainerStreak, setTrainerStreak] = useState(0);

  const tree = useMemo(() => buildOpeningTree(games, color), [games, color]);

  // Walk tree along moveLine
  const currentState = useMemo(() => {
    const chess = new Chess();
    let node: TreeNode | undefined = tree;
    let lastMove: { from: string; to: string } | null = null;
    for (const san of moveLine) {
      const mv = chess.move(san);
      if (!mv) break;
      lastMove = { from: mv.from, to: mv.to };
      node = node?.children.get(san);
    }
    const children = node
      ? Array.from(node.children.values()).sort((a, b) => b.count - a.count)
      : [];
    return { fen: chess.fen(), turn: chess.turn(), lastMove, node, children };
  }, [tree, moveLine]);

  const handleSelectMove = (san: string) => {
    playChessSound(soundForSan(san));
    setMoveLine((prev) => [...prev, san]);
    setTrainerMsg(null);
  };

  const resetLine = () => {
    setMoveLine([]);
    setTrainerMsg(null);
    if (mode === 'train' && color === 'black') {
      // Auto-play weighted White first move from history
      const firstOptions = Array.from(tree.children.values()).sort((a, b) => b.count - a.count);
      if (firstOptions.length > 0) {
        const pick = weightedRandom(firstOptions);
        setTimeout(() => {
          playChessSound(soundForSan(pick.san));
          setMoveLine([pick.san]);
        }, 250);
      }
    }
  };

  const weightedRandom = (nodes: TreeNode[]): TreeNode => {
    const total = nodes.reduce((s, n) => s + n.count, 0);
    let r = Math.random() * total;
    for (const n of nodes) {
      r -= n.count;
      if (r <= 0) return n;
    }
    return nodes[0];
  };

  const handleBoardMove = (from: string, to: string, promotion?: string) => {
    try {
      const c = new Chess(currentState.fen);
      const mv = c.move({ from, to, promotion });
      if (!mv) return false;
      playChessSound(soundForSan(mv.san));

      const nextLine = [...moveLine, mv.san];
      setMoveLine(nextLine);

      if (mode === 'train') {
        const matchingNode = currentState.children.find((ch) => ch.san === mv.san);
        const totalGamesHere = currentState.children.reduce((s, ch) => s + ch.count, 0);

        if (matchingNode && matchingNode.count > 0) {
          const wr = Math.round((matchingNode.wins / matchingNode.count) * 100);
          setTrainerStreak((s) => s + 1);
          setTrainerMsg({
            ok: wr >= 35,
            text: `Mossa del tuo repertorio (${matchingNode.count} partite, ${wr}% vittorie).`,
          });

          // Auto-play opponent's most common real response
          const oppChoices = Array.from(matchingNode.children.values()).sort((a, b) => b.count - a.count);
          if (oppChoices.length > 0) {
            const reply = weightedRandom(oppChoices);
            window.setTimeout(() => {
              playChessSound(soundForSan(reply.san));
              setMoveLine([...nextLine, reply.san]);
            }, 350);
          } else {
            setTrainerMsg({
              ok: true,
              text: 'Fine della teoria del tuo storico! Ottima sequenza.',
            });
          }
        } else if (totalGamesHere > 0) {
          setTrainerStreak(0);
          const best = currentState.children.sort((a, b) => b.wins / Math.max(b.count, 1) - a.wins / Math.max(a.count, 1))[0];
          setTrainerMsg({
            ok: false,
            text: `Mossa nuova fuori dal tuo storico. Qui giocavi spesso ${formatSan(best.san, notationLang)}.`,
          });
        }
      }
      return true;
    } catch {
      return false;
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#151b22] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('explore');
              setTrainerMsg(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === 'explore' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Esplora Albero
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('train');
              setTrainerMsg(null);
              if (color === 'black' && moveLine.length === 0) resetLine();
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === 'train' ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <Target className="h-3.5 w-3.5" />
            Allena Repertorio
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex overflow-hidden rounded-lg border border-slate-700">
            {(['white', 'black'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setColor(c);
                  setMoveLine([]);
                  setTrainerMsg(null);
                }}
                className={`px-3 py-1 text-xs font-semibold transition ${
                  color === c ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                Come {c === 'white' ? 'Bianco' : 'Nero'}
              </button>
            ))}
          </div>
          {mode === 'train' && (
            <span className="rounded-lg bg-amber-500/15 px-2.5 py-1 font-mono text-xs font-bold text-amber-300">
              Serie: {trainerStreak}
            </span>
          )}
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,500px)_1fr]">
        <div className="mx-auto w-full max-w-[500px] space-y-2.5">
          <ChessBoard
            fen={currentState.fen}
            flipped={color === 'black'}
            interactive
            theme={boardTheme}
            lastMove={currentState.lastMove}
            onMove={handleBoardMove}
          />
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#151b22] px-3 py-2 text-xs">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMoveLine((prev) => prev.slice(0, -1))}
                disabled={moveLine.length === 0}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-200 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Indietro
              </button>
              <button
                type="button"
                onClick={resetLine}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-200 hover:bg-slate-700"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Riparti
              </button>
            </div>
            <span className="truncate pl-2 font-mono text-slate-400">
              {moveLine.length === 0
                ? 'Posizione iniziale'
                : moveLine.map((s) => formatSan(s, notationLang)).join(' ')}
            </span>
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#151b22] p-5">
          <div>
            <h3 className="text-base font-bold text-white">
              {mode === 'explore' ? 'Albero delle tue Aperture' : 'Allenatore di Apertura'}
            </h3>
            <p className="text-xs text-slate-400">
              Costruito sulle tue <strong className="text-white">{tree.count}</strong> partite reali col{' '}
              {color === 'white' ? 'Bianco' : 'Nero'}.
            </p>
          </div>

          {trainerMsg && (
            <div
              className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                trainerMsg.ok
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
              }`}
            >
              {trainerMsg.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              {trainerMsg.text}
            </div>
          )}

          {currentState.children.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-[#0f1419] p-6 text-center text-xs text-slate-400">
              Nessuna continuazione registrata nello storico da questa posizione.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-2">Mossa</th>
                    <th className="px-2 py-2">Partite</th>
                    <th className="px-2 py-2">Risultati (V / P / S)</th>
                    <th className="py-2 pl-2 text-right">Winrate</th>
                  </tr>
                </thead>
                <tbody>
                  {currentState.children.map((child) => {
                    const wr = Math.round((child.wins / child.count) * 100);
                    const dr = Math.round((child.draws / child.count) * 100);
                    const lr = Math.max(0, 100 - wr - dr);
                    return (
                      <tr
                        key={child.san}
                        onClick={() => handleSelectMove(child.san)}
                        className="cursor-pointer border-b border-slate-800/50 transition hover:bg-slate-800/60 last:border-0"
                      >
                        <td className="py-2.5 pr-2 font-mono text-sm font-bold text-white">
                          {formatSan(child.san, notationLang)}
                        </td>
                        <td className="px-2 py-2.5 font-mono text-slate-300">{child.count}</td>
                        <td className="px-2 py-2.5">
                          <div className="flex h-2.5 w-32 overflow-hidden rounded-full bg-slate-800">
                            <div className="bg-emerald-500" style={{ width: `${wr}%` }} title={`Vittorie: ${child.wins}`} />
                            <div className="bg-slate-400" style={{ width: `${dr}%` }} title={`Patte: ${child.draws}`} />
                            <div className="bg-red-500" style={{ width: `${lr}%` }} title={`Sconfitte: ${child.losses}`} />
                          </div>
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono font-bold text-emerald-300">
                          {wr}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
