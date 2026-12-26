import type { NotationLang } from '../types/chess';

const EN_TO_IT: Record<string, string> = {
  K: 'R',
  Q: 'D',
  R: 'T',
  B: 'A',
  N: 'C',
};

/**
 * Converts standard English SAN (e.g. "Nf3+", "Qxd7#", "e8=Q") into Italian SAN ("Cf3+", "Dxd7#", "e8=D").
 * Leaves castling ("O-O", "O-O-O") and file letters a-h untouched.
 */
export function formatSan(san: string, lang: NotationLang = 'it'): string {
  if (!san || lang === 'en') return san || '';
  if (san.startsWith('O-O')) return san;

  let out = san;
  // Leading piece letter
  if (EN_TO_IT[out[0]]) {
    out = EN_TO_IT[out[0]] + out.slice(1);
  }
  // Promotion piece letter (=Q, =R, =B, =N)
  out = out.replace(/=([QRBN])/, (_, p) => `=${EN_TO_IT[p] || p}`);
  return out;
}

export function formatPvSan(pv: string, lang: NotationLang = 'it'): string {
  if (!pv || lang === 'en') return pv || '';
  return pv
    .split(/\s+/)
    .map((tok) => formatSan(tok, lang))
    .join(' ');
}
