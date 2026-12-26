export type PieceColor = 'w' | 'b';
export type UserColor = 'white' | 'black';
export type UserResult = 'win' | 'loss' | 'draw';
export type GamePhase = 'opening' | 'middlegame' | 'endgame';
export type BoardTheme = 'classic' | 'wood' | 'slate' | 'ocean';
export type NotationLang = 'it' | 'en';
export type EngineMode = 'native' | 'wasm';

export type TacticalTag =
  | 'hangingPiece'
  | 'missedFreePiece'
  | 'missedMate'
  | 'allowedMate'
  | 'badTrade'
  | 'forkOrTactic'
  | 'openingError'
  | 'endgameError';

export type MoveClassification =
  | 'book'
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export interface EngineEval {
  cp: number;
  mate: number | null; // +N white mates, -N black mates, 0 game over checkmate
  bestMoveUci: string;
  bestMoveSan?: string;
  pvUci: string[];
  pvSan?: string;
  secondBest?: {
    cp: number;
    mate: number | null;
    moveUci: string;
  } | null;
  depth: number;
}

export interface EngineStatus {
  nativeAvailable: boolean;
  engineName: string;
  threads: number;
  exePath?: string | null;
}

export interface MoveAnalysis {
  ply: number;
  moveNumber: number;
  color: PieceColor;
  isUser: boolean;
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  fenBefore: string;
  fenAfter: string;
  evalBefore: EngineEval;
  evalAfter: EngineEval;
  winPctBefore: number;
  winPctAfter: number;
  winLoss: number;
  accuracy: number;
  classification: MoveClassification;
  phase: GamePhase;
  clockSec: number | null;
  bestMoveUci: string;
  bestMoveSan: string;
  pvSan: string;
  tacticalTag?: TacticalTag | null;
  tacticalDetail?: string;
}

export interface ClassificationCounts {
  brilliant: number;
  great: number;
  best: number;
  excellent: number;
  good: number;
  book: number;
  inaccuracy: number;
  mistake: number;
  miss: number;
  blunder: number;
}

export interface CoachReview {
  source: 'gemini' | 'stockfish-fallback';
  model?: string;
  mode?: string;
  generatedAt: string;
  summary: string;
  strengths: string[];
  improvements: string[];
  moveComments: Record<string, string>;
  hasAllMoves?: boolean;
  error?: string;
}

export interface PuzzleStatus {
  solved?: boolean;
  attempted?: boolean;
  box?: number; // Spaced Repetition box 0..4
  streak?: number;
  nextReviewAt?: string | null;
  updatedAt?: string;
}

export interface GamePlayer {
  username: string;
  rating: number;
  result: string;
}

export interface AnalysisSummary {
  depth: number;
  whiteAccuracy: number;
  blackAccuracy: number;
  userAccuracy: number;
  estimatedElo?: { white: number; black: number } | null;
  engineLabel?: string;
  counts: {
    white: ClassificationCounts;
    black: ClassificationCounts;
  };
  hasCoachReview: boolean;
  analyzedAt: string;
}

export interface GameRecord {
  id: string;
  url: string;
  endTime: number;
  date: string;
  timeClass: string;
  timeControl: string;
  rated: boolean;
  rules: string;
  pgn: string;
  eco: string;
  ecoUrl: string;
  openingName: string;
  termination: string;
  white: GamePlayer;
  black: GamePlayer;
  userColor: UserColor;
  userResult: UserResult;
  userResultDetail: string;
  opponentUsername: string;
  opponentRating: number;
  userRating: number;
  clocks: number[];
  chessComAccuracy: { white: number | null; black: number | null } | null;
  source?: 'chesscom' | 'pgn' | 'sparring';
  analyzed?: boolean;
  analysisSummary?: AnalysisSummary | null;
}

export interface GameAnalysis {
  gameId: string;
  gameUrl?: string;
  pgn: string;
  date: string;
  timeClass: string;
  openingName: string;
  eco?: string;
  userColor: UserColor;
  userResult: UserResult;
  userUsername: string;
  opponentUsername: string;
  userRating: number;
  opponentRating: number;
  depth: number;
  engineLabel?: string;
  estimatedElo?: { white: number; black: number };
  startEval: EngineEval;
  moves: MoveAnalysis[];
  whiteAccuracy: number;
  blackAccuracy: number;
  phaseAccuracy: {
    white: Record<GamePhase, number | null>;
    black: Record<GamePhase, number | null>;
  };
  counts: {
    white: ClassificationCounts;
    black: ClassificationCounts;
  };
  coachReview?: CoachReview | null;
  puzzleStatuses?: Record<string, PuzzleStatus>;
  analyzedAt: string;
}

export interface RatingStat {
  last?: { rating: number; date: number; rd?: number };
  best?: { rating: number; date: number; game?: string };
  record?: { win: number; loss: number; draw: number };
}

export interface PlayerProfile {
  username: string;
  name: string;
  avatar: string;
  country: string;
  followers: number;
  title: string;
  url: string;
  status: string;
  stats: {
    rapid: RatingStat | null;
    blitz: RatingStat | null;
    bullet: RatingStat | null;
    daily: RatingStat | null;
    tactics: { highest?: { rating: number }; lowest?: { rating: number } } | null;
    puzzleRush: { best?: { score: number; total_attempts: number } } | null;
  };
}

export interface PersonalPuzzle {
  id: string;
  gameId: string;
  ply: number;
  moveNumber: number;
  color: PieceColor;
  userColor: UserColor;
  openingName: string;
  opponentUsername: string;
  date: string;
  timeClass: string;
  fenBefore: string;
  playedSan: string;
  playedUci: string;
  bestMoveUci: string;
  bestMoveSan: string;
  pvSan: string;
  classification: MoveClassification;
  tacticalTag?: TacticalTag | null;
  tacticalDetail?: string;
  winLoss: number;
  evalBefore: EngineEval;
  evalAfter: EngineEval;
  solved: boolean;
  attempted: boolean;
  box: number;
  streak: number;
  nextReviewAt: string | null;
  isDue: boolean;
}

export interface TacticalPuzzle {
  id: string;
  title: string;
  theme: string;
  themeLabel: string;
  rating: number;
  fen: string;
  lastMove?: { from: string; to: string } | null;
  solutionUci: string[];
  hint: string;
  source: 'library' | 'lichess-daily' | 'lichess-pack';
  lichessId?: string;
}

export interface LessonChallenge {
  prompt: string;
  validUci: string[];
  successText: string;
  hint: string;
}

export interface LessonStep {
  title: string;
  text: string;
  fen: string;
  arrows?: Array<{ from: string; to: string; color?: string }>;
  challenge?: LessonChallenge;
}

export interface InteractiveLesson {
  id: string;
  title: string;
  level: string;
  category: string;
  duration: string;
  summary: string;
  steps: LessonStep[];
  completed?: boolean;
}

export interface CustomGeminiLesson {
  id: string;
  topic: string;
  title: string;
  overview: string;
  keyRules: string[];
  commonMistakes: string[];
  checklist: string[];
  practiceTip: string;
  createdAt: string;
  model?: string;
}

export interface InsightsCoachPlan {
  source: 'gemini' | 'stockfish-fallback';
  model?: string;
  generatedAt?: string;
  headline?: string;
  plan: string;
  priorities: string[];
  openingAdvice?: string;
  timeAdvice?: string;
  error?: string;
}

export interface ProfileState {
  puzzleRating: number;
  solvedTacticalIds: string[];
  puzzleStreak: number;
  bestStreak: number;
  rushHighScore: number;
  completedLessons: string[];
  savedInsightsPlan: InsightsCoachPlan | null;
  customLessons: CustomGeminiLesson[];
}

export interface GeminiHealth {
  ok: boolean;
  configured: boolean;
  mode: string | null;
  model: string | null;
  message: string;
}

export type AppTab = 'games' | 'review' | 'insights' | 'puzzles' | 'academy';
