import type { GameAnalysis, MoveClassification } from '../types/chess';

const NAG_MAP: Partial<Record<MoveClassification, string>> = {
  brilliant: '$3',
  great: '$1',
  inaccuracy: '$6',
  mistake: '$2',
  miss: '$2',
  blunder: '$4',
};

function sanitizeComment(text: string): string {
  return text.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
}

function formatEvalPgn(cp: number, mate: number | null): string {
  if (mate !== null && mate !== undefined) {
    if (mate === 0) return cp >= 0 ? '#0' : '#-0';
    return `#${mate}`;
  }
  const pawns = (cp || 0) / 100;
  return pawns.toFixed(2);
}

export function buildAnnotatedPgn(analysis: GameAnalysis): string {
  const whiteName =
    analysis.userColor === 'white' ? analysis.userUsername : analysis.opponentUsername;
  const blackName =
    analysis.userColor === 'black' ? analysis.userUsername : analysis.opponentUsername;
  const whiteElo =
    analysis.userColor === 'white' ? analysis.userRating : analysis.opponentRating;
  const blackElo =
    analysis.userColor === 'black' ? analysis.userRating : analysis.opponentRating;

  let resultStr = '*';
  if (analysis.userResult === 'draw') resultStr = '1/2-1/2';
  else if (
    (analysis.userResult === 'win' && analysis.userColor === 'white') ||
    (analysis.userResult === 'loss' && analysis.userColor === 'black')
  ) {
    resultStr = '1-0';
  } else if (
    (analysis.userResult === 'win' && analysis.userColor === 'black') ||
    (analysis.userResult === 'loss' && analysis.userColor === 'white')
  ) {
    resultStr = '0-1';
  }

  const dateStr = analysis.date
    ? new Date(analysis.date).toISOString().slice(0, 10).replace(/-/g, '.')
    : '????.??.??';

  const headers = [
    `[Event "Chess Coach Review (${analysis.timeClass})"]`,
    `[Site "${analysis.gameUrl || 'Chess Coach Local'}"]`,
    `[Date "${dateStr}"]`,
    `[White "${whiteName}"]`,
    `[Black "${blackName}"]`,
    `[Result "${resultStr}"]`,
    `[WhiteElo "${whiteElo || '?'}"]`,
    `[BlackElo "${blackElo || '?'}"]`,
    analysis.eco ? `[ECO "${analysis.eco}"]` : '',
    `[Opening "${analysis.openingName}"]`,
    `[Annotator "Chess Coach (Stockfish d${analysis.depth}${analysis.coachReview?.source === 'gemini' ? ' + Gemini AI' : ''})"]`,
  ].filter(Boolean);

  const summary = analysis.coachReview?.summary
    ? `{ ${sanitizeComment(analysis.coachReview.summary)} } `
    : '';

  const moveTokens: string[] = [];
  for (const m of analysis.moves) {
    const nag = NAG_MAP[m.classification] ? ` ${NAG_MAP[m.classification]}` : '';
    const evalTag = `[%eval ${formatEvalPgn(m.evalAfter.cp, m.evalAfter.mate)}]`;
    const aiComment = analysis.coachReview?.moveComments?.[String(m.ply)];
    const commentParts = [evalTag];
    if (aiComment) {
      commentParts.push(sanitizeComment(aiComment));
    } else if (
      ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(m.classification) &&
      m.bestMoveSan &&
      m.bestMoveSan !== m.san
    ) {
      commentParts.push(`Migliore: ${m.bestMoveSan}`);
    }
    const comment = ` { ${commentParts.join(' ')} }`;

    if (m.color === 'w') {
      moveTokens.push(`${m.moveNumber}. ${m.san}${nag}${comment}`);
    } else {
      moveTokens.push(`${m.san}${nag}${comment}`);
    }
  }

  return `${headers.join('\n')}\n\n${summary}${moveTokens.join(' ')} ${resultStr}\n`;
}

export function downloadTextFile(filename: string, content: string, mime = 'application/x-chess-pgn') {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
