import crypto from 'node:crypto';
import { Chess } from 'chess.js';
import { getCache, setCache } from './storage.mjs';

const USER_AGENT = 'ChessCoachLocalMVP/1.0 (personal-local-use)';
const PROFILE_TTL_MS = 5 * 60 * 1000;
const GAMES_TTL_MS = 2 * 60 * 1000;

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
  });
  if (res.status === 404) {
    const err = new Error('Utente non trovato su Chess.com');
    err.status = 404;
    throw err;
  }
  if (!res.ok) {
    const err = new Error(`Errore API Chess.com (${res.status}) per ${url}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

function parsePgnHeaders(pgn = '') {
  const headers = {};
  const regex = /^\[(\w+)\s+"([^"]*)"\]$/gm;
  let m;
  while ((m = regex.exec(pgn)) !== null) {
    headers[m[1]] = m[2];
  }
  return headers;
}

function formatOpeningFromEcoUrl(ecoUrl = '', eco = '') {
  if (ecoUrl) {
    const match = ecoUrl.match(/\/openings\/(.+)$/i);
    if (match) {
      let slug = match[1].split('?')[0].split('#')[0];
      slug = slug.replace(/\.\.\./g, ' ');
      const parts = slug.split('-');
      const cleaned = [];
      for (const p of parts) {
        if (/^\d+\./.test(p)) break;
        cleaned.push(p);
      }
      const name = (cleaned.length > 0 ? cleaned.join(' ') : parts.slice(0, 4).join(' '))
        .replace(/\s+/g, ' ')
        .trim();
      if (name) return name;
    }
  }
  return eco ? `Apertura ${eco}` : 'Apertura sconosciuta';
}

function parseClocksFromPgn(pgn = '') {
  const clocks = [];
  const regex = /\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/g;
  let m;
  while ((m = regex.exec(pgn)) !== null) {
    const hours = Number(m[1]);
    const mins = Number(m[2]);
    const secs = Number(m[3]);
    clocks.push(Math.round((hours * 3600 + mins * 60 + secs) * 10) / 10);
  }
  return clocks;
}

function normalizeUserResult(colorResult) {
  if (colorResult === 'win') return 'win';
  if (['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'].includes(colorResult)) {
    return 'draw';
  }
  return 'loss';
}

function extractGameId(rawGame) {
  if (rawGame.uuid) return rawGame.uuid;
  if (rawGame.url) {
    const m = rawGame.url.match(/\/([^/]+)$/);
    if (m) return `game_${m[1]}`;
  }
  return `game_${rawGame.end_time}_${rawGame.white?.username || 'w'}_${rawGame.black?.username || 'b'}`;
}

export function normalizeGame(rawGame, lowerUsername) {
  const headers = parsePgnHeaders(rawGame.pgn);
  const whiteUser = rawGame.white?.username || headers.White || 'Bianco';
  const blackUser = rawGame.black?.username || headers.Black || 'Nero';
  const userColor = whiteUser.toLowerCase() === lowerUsername ? 'white' : 'black';
  const userSide = rawGame[userColor] || {};
  const opponentSide = rawGame[userColor === 'white' ? 'black' : 'white'] || {};

  const eco = headers.ECO || '';
  const ecoUrl = headers.ECOUrl || rawGame.eco || '';
  const openingName = formatOpeningFromEcoUrl(ecoUrl, eco);
  const clocks = parseClocksFromPgn(rawGame.pgn);

  return {
    id: extractGameId(rawGame),
    url: rawGame.url || '',
    endTime: rawGame.end_time || 0,
    date: rawGame.end_time ? new Date(rawGame.end_time * 1000).toISOString() : '',
    timeClass: rawGame.time_class || 'rapid',
    timeControl: rawGame.time_control || '',
    rated: Boolean(rawGame.rated),
    rules: rawGame.rules || 'chess',
    pgn: rawGame.pgn || '',
    eco,
    ecoUrl,
    openingName,
    termination: headers.Termination || '',
    white: {
      username: whiteUser,
      rating: rawGame.white?.rating ?? 0,
      result: rawGame.white?.result || '',
    },
    black: {
      username: blackUser,
      rating: rawGame.black?.rating ?? 0,
      result: rawGame.black?.result || '',
    },
    userColor,
    userResult: normalizeUserResult(userSide.result),
    userResultDetail: userSide.result || '',
    opponentUsername: opponentSide.username || '',
    opponentRating: opponentSide.rating ?? 0,
    userRating: userSide.rating ?? 0,
    clocks,
    chessComAccuracy: rawGame.accuracies
      ? {
          white: typeof rawGame.accuracies.white === 'number' ? rawGame.accuracies.white : null,
          black: typeof rawGame.accuracies.black === 'number' ? rawGame.accuracies.black : null,
        }
      : null,
    source: 'chesscom',
  };
}

/**
 * Parses a pasted PGN or locally played sparring game into a normalized GameRecord.
 */
export function parseCustomPgnGame({
  pgn,
  userUsername = 'Belugaexe',
  userColor = 'white',
  openingName,
  opponentUsername,
  opponentRating = 0,
  userRating = 0,
  timeClass = 'rapid',
  result,
  source = 'pgn',
}) {
  if (!pgn || typeof pgn !== 'string' || !pgn.trim()) {
    const err = new Error('PGN vuoto o non valido');
    err.status = 400;
    throw err;
  }

  const chess = new Chess();
  chess.loadPgn(pgn);
  if (chess.history().length === 0) {
    const err = new Error('Il PGN non contiene mosse valide');
    err.status = 400;
    throw err;
  }

  const headers = parsePgnHeaders(pgn);
  const pgnResult = result || headers.Result || '*';

  const whiteName =
    headers.White || (userColor === 'white' ? userUsername : opponentUsername || 'Bot');
  const blackName =
    headers.Black || (userColor === 'black' ? userUsername : opponentUsername || 'Bot');

  let finalUserColor = userColor;
  if (headers.White && headers.White.toLowerCase() === userUsername.toLowerCase()) {
    finalUserColor = 'white';
  } else if (headers.Black && headers.Black.toLowerCase() === userUsername.toLowerCase()) {
    finalUserColor = 'black';
  }

  let userResult = 'draw';
  if (pgnResult === '1-0') {
    userResult = finalUserColor === 'white' ? 'win' : 'loss';
  } else if (pgnResult === '0-1') {
    userResult = finalUserColor === 'black' ? 'win' : 'loss';
  } else if (pgnResult === '1/2-1/2') {
    userResult = 'draw';
  } else if (chess.isCheckmate()) {
    const loser = chess.turn(); // side to move is mated
    const userWon =
      (loser === 'b' && finalUserColor === 'white') ||
      (loser === 'w' && finalUserColor === 'black');
    userResult = userWon ? 'win' : 'loss';
  } else {
    userResult = 'draw';
  }

  const idHash = crypto.createHash('sha1').update(`${source}:${Date.now()}:${pgn}`).digest('hex').slice(0, 12);
  const nowSec = Math.floor(Date.now() / 1000);
  const eco = headers.ECO || '';
  const resolvedOpening =
    openingName || headers.Opening || formatOpeningFromEcoUrl(headers.ECOUrl || '', eco);

  const wRating = Number(headers.WhiteElo) || (finalUserColor === 'white' ? userRating : opponentRating) || 0;
  const bRating = Number(headers.BlackElo) || (finalUserColor === 'black' ? userRating : opponentRating) || 0;

  return {
    id: `${source}_${idHash}`,
    url: '',
    endTime: nowSec,
    date: new Date(nowSec * 1000).toISOString(),
    timeClass,
    timeControl: headers.TimeControl || '',
    rated: false,
    rules: 'chess',
    pgn,
    eco,
    ecoUrl: headers.ECOUrl || '',
    openingName: resolvedOpening,
    termination: headers.Termination || '',
    white: {
      username: whiteName,
      rating: wRating,
      result: userResult === 'draw' ? 'agreed' : (finalUserColor === 'white') === (userResult === 'win') ? 'win' : 'resigned',
    },
    black: {
      username: blackName,
      rating: bRating,
      result: userResult === 'draw' ? 'agreed' : (finalUserColor === 'black') === (userResult === 'win') ? 'win' : 'resigned',
    },
    userColor: finalUserColor,
    userResult,
    userResultDetail: pgnResult,
    opponentUsername: finalUserColor === 'white' ? blackName : whiteName,
    opponentRating: finalUserColor === 'white' ? bRating : wRating,
    userRating: finalUserColor === 'white' ? wRating : bRating,
    clocks: parseClocksFromPgn(pgn),
    chessComAccuracy: null,
    source,
  };
}

export async function fetchPlayerProfile(username, forceRefresh = false) {
  const lower = username.trim().toLowerCase();
  const cacheKey = `profile_${lower}`;
  if (!forceRefresh) {
    const cached = getCache(cacheKey, PROFILE_TTL_MS);
    if (cached) return cached;
  }

  const [profile, stats] = await Promise.all([
    fetchJson(`https://api.chess.com/pub/player/${encodeURIComponent(lower)}`),
    fetchJson(`https://api.chess.com/pub/player/${encodeURIComponent(lower)}/stats`).catch(() => ({})),
  ]);

  const data = {
    username: profile.username || username,
    name: profile.name || '',
    avatar: profile.avatar || '',
    country: profile.country ? profile.country.split('/').pop() : '',
    followers: profile.followers || 0,
    title: profile.title || '',
    url: profile.url || `https://www.chess.com/member/${lower}`,
    status: profile.status || '',
    stats: {
      rapid: stats.chess_rapid || null,
      blitz: stats.chess_blitz || null,
      bullet: stats.chess_bullet || null,
      daily: stats.chess_daily || null,
      tactics: stats.tactics || null,
      puzzleRush: stats.puzzle_rush || null,
    },
  };

  setCache(cacheKey, data);
  return data;
}

export async function fetchRecentGames(username, { forceRefresh = false, maxGames = 150, maxArchives = 6 } = {}) {
  const lower = username.trim().toLowerCase();
  const cacheKey = `games_${lower}_${maxGames}_${maxArchives}`;
  if (!forceRefresh) {
    const cached = getCache(cacheKey, GAMES_TTL_MS);
    if (cached) return cached;
  }

  const archivesResp = await fetchJson(
    `https://api.chess.com/pub/player/${encodeURIComponent(lower)}/games/archives`
  );
  const archives = Array.isArray(archivesResp.archives) ? archivesResp.archives : [];
  const recentArchives = archives.slice(-maxArchives).reverse();

  const games = [];
  for (const archiveUrl of recentArchives) {
    if (games.length >= maxGames) break;
    try {
      const monthData = await fetchJson(archiveUrl);
      const monthGames = Array.isArray(monthData.games) ? monthData.games : [];
      for (let i = monthGames.length - 1; i >= 0; i--) {
        const g = monthGames[i];
        if ((g.rules || 'chess') !== 'chess') continue;
        if (!g.pgn) continue;
        games.push(normalizeGame(g, lower));
        if (games.length >= maxGames) break;
      }
    } catch (err) {
      console.warn(`[chesscom] Failed fetching archive ${archiveUrl}:`, err.message);
    }
  }

  setCache(cacheKey, games);
  return games;
}
