import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');
const cacheDir = path.join(dataDir, 'cache');
const analysesFile = path.join(dataDir, 'analyses.json');
const profileStateFile = path.join(dataDir, 'profile-state.json');
const customGamesFile = path.join(dataDir, 'custom-games.json');

const DEFAULT_PROFILE_STATE = {
  puzzleRating: 600,
  solvedTacticalIds: [],
  puzzleStreak: 0,
  bestStreak: 0,
  rushHighScore: 0,
  completedLessons: [],
  savedInsightsPlan: null,
  customLessons: [],
};

function ensureDirs() {
  fs.mkdirSync(cacheDir, { recursive: true });
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    console.warn(`[storage] Failed reading ${filePath}:`, err.message);
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  ensureDirs();
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function getCache(key, ttlMs) {
  ensureDirs();
  const safeKey = key.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = path.join(cacheDir, `${safeKey}.json`);
  const record = readJsonSafe(filePath, null);
  if (!record || typeof record.savedAt !== 'number') return null;
  if (Date.now() - record.savedAt > ttlMs) return null;
  return record.value;
}

export function setCache(key, value) {
  ensureDirs();
  const safeKey = key.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = path.join(cacheDir, `${safeKey}.json`);
  writeJsonAtomic(filePath, { savedAt: Date.now(), value });
}

export function getAllAnalyses() {
  ensureDirs();
  return readJsonSafe(analysesFile, {});
}

export function getAnalysis(gameId) {
  const all = getAllAnalyses();
  return all[gameId] || null;
}

export function saveAnalysis(gameId, analysis) {
  const all = getAllAnalyses();
  const existing = all[gameId] || {};
  const merged = {
    ...existing,
    ...analysis,
    gameId,
    updatedAt: new Date().toISOString(),
  };
  all[gameId] = merged;
  writeJsonAtomic(analysesFile, all);
  return merged;
}

export function patchAnalysis(gameId, updater) {
  const all = getAllAnalyses();
  const existing = all[gameId];
  if (!existing) return null;
  const updated = updater(existing);
  updated.updatedAt = new Date().toISOString();
  all[gameId] = updated;
  writeJsonAtomic(analysesFile, all);
  return updated;
}

export function getProfileState() {
  ensureDirs();
  const stored = readJsonSafe(profileStateFile, {});
  return {
    ...DEFAULT_PROFILE_STATE,
    ...stored,
    solvedTacticalIds: Array.isArray(stored.solvedTacticalIds) ? stored.solvedTacticalIds : [],
    completedLessons: Array.isArray(stored.completedLessons) ? stored.completedLessons : [],
    customLessons: Array.isArray(stored.customLessons) ? stored.customLessons : [],
  };
}

export function updateProfileState(updater) {
  const current = getProfileState();
  const updated = updater(current);
  writeJsonAtomic(profileStateFile, updated);
  return updated;
}

export function getCustomGames() {
  ensureDirs();
  const list = readJsonSafe(customGamesFile, []);
  return Array.isArray(list) ? list : [];
}

export function addCustomGame(game) {
  const list = getCustomGames();
  const filtered = list.filter((g) => g.id !== game.id);
  const next = [game, ...filtered].slice(0, 100);
  writeJsonAtomic(customGamesFile, next);
  return game;
}
