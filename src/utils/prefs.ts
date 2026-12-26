import type { BoardTheme, EngineMode, NotationLang } from '../types/chess';

export interface UserPrefs {
  boardTheme: BoardTheme;
  soundMuted: boolean;
  showEngineArrows: boolean;
  autoCoachReview: boolean;
  notationLang: NotationLang;
  engineMode: EngineMode;
}

const KEYS = {
  boardTheme: 'chessCoachBoardTheme',
  soundMuted: 'chessCoachMuted',
  showEngineArrows: 'chessCoachShowArrows',
  autoCoachReview: 'chessCoachAutoReview',
  notationLang: 'chessCoachNotationLang',
  engineMode: 'chessCoachEngineMode',
} as const;

export function getPrefs(): UserPrefs {
  if (typeof window === 'undefined') {
    return {
      boardTheme: 'classic',
      soundMuted: false,
      showEngineArrows: true,
      autoCoachReview: false,
      notationLang: 'it',
      engineMode: 'native',
    };
  }
  const theme = localStorage.getItem(KEYS.boardTheme) as BoardTheme | null;
  const validThemes: BoardTheme[] = ['classic', 'wood', 'slate', 'ocean'];
  const lang = localStorage.getItem(KEYS.notationLang);
  const eng = localStorage.getItem(KEYS.engineMode);
  return {
    boardTheme: theme && validThemes.includes(theme) ? theme : 'classic',
    soundMuted: localStorage.getItem(KEYS.soundMuted) === '1',
    showEngineArrows: localStorage.getItem(KEYS.showEngineArrows) !== '0',
    autoCoachReview: localStorage.getItem(KEYS.autoCoachReview) === '1',
    notationLang: lang === 'en' ? 'en' : 'it',
    engineMode: eng === 'wasm' ? 'wasm' : 'native',
  };
}

export function savePref<K extends keyof UserPrefs>(key: K, value: UserPrefs[K]) {
  if (typeof window === 'undefined') return;
  if (key === 'boardTheme' || key === 'notationLang' || key === 'engineMode') {
    localStorage.setItem(KEYS[key], String(value));
  } else {
    localStorage.setItem(KEYS[key], value ? '1' : '0');
  }
}
