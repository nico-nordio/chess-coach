import { getPrefs } from './prefs';

export type ChessSoundType =
  | 'move'
  | 'capture'
  | 'check'
  | 'castle'
  | 'promote'
  | 'correct'
  | 'wrong'
  | 'gameEnd';

let audioCtx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  opts: {
    freq: number;
    endFreq?: number;
    duration: number;
    type?: OscillatorType;
    gain?: number;
    delay?: number;
  }
) {
  const now = ctx.currentTime + (opts.delay || 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type || 'triangle';
  osc.frequency.setValueAtTime(opts.freq, now);
  if (opts.endFreq) {
    osc.frequency.exponentialRampToValueAtTime(opts.endFreq, now + opts.duration);
  }
  const peak = opts.gain ?? 0.14;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peak, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + opts.duration + 0.02);
}

export function playChessSound(type: ChessSoundType) {
  try {
    if (getPrefs().soundMuted) return;
    const ctx = getContext();
    if (!ctx) return;

    switch (type) {
      case 'move':
        playTone(ctx, { freq: 310, endFreq: 165, duration: 0.065, type: 'triangle', gain: 0.16 });
        break;
      case 'capture':
        playTone(ctx, { freq: 240, endFreq: 95, duration: 0.09, type: 'sawtooth', gain: 0.13 });
        playTone(ctx, { freq: 520, endFreq: 200, duration: 0.05, type: 'triangle', gain: 0.08, delay: 0.015 });
        break;
      case 'castle':
        playTone(ctx, { freq: 290, endFreq: 170, duration: 0.06, type: 'triangle', gain: 0.14 });
        playTone(ctx, { freq: 340, endFreq: 190, duration: 0.06, type: 'triangle', gain: 0.14, delay: 0.085 });
        break;
      case 'promote':
        playTone(ctx, { freq: 440, duration: 0.08, type: 'sine', gain: 0.12 });
        playTone(ctx, { freq: 660, duration: 0.12, type: 'sine', gain: 0.12, delay: 0.07 });
        break;
      case 'check':
        playTone(ctx, { freq: 680, endFreq: 520, duration: 0.09, type: 'square', gain: 0.07 });
        playTone(ctx, { freq: 540, endFreq: 420, duration: 0.11, type: 'triangle', gain: 0.09, delay: 0.05 });
        break;
      case 'correct':
        playTone(ctx, { freq: 523.25, duration: 0.09, type: 'sine', gain: 0.12 });
        playTone(ctx, { freq: 659.25, duration: 0.11, type: 'sine', gain: 0.12, delay: 0.08 });
        playTone(ctx, { freq: 783.99, duration: 0.18, type: 'sine', gain: 0.12, delay: 0.16 });
        break;
      case 'wrong':
        playTone(ctx, { freq: 220, endFreq: 155, duration: 0.18, type: 'sawtooth', gain: 0.09 });
        break;
      case 'gameEnd':
        playTone(ctx, { freq: 392, duration: 0.16, type: 'triangle', gain: 0.12 });
        playTone(ctx, { freq: 493.88, duration: 0.16, type: 'triangle', gain: 0.12, delay: 0.14 });
        playTone(ctx, { freq: 587.33, duration: 0.28, type: 'triangle', gain: 0.13, delay: 0.28 });
        break;
    }
  } catch {
    // Ignore audio errors silently
  }
}

export function soundForSan(san: string): ChessSoundType {
  if (san.includes('#')) return 'gameEnd';
  if (san.includes('+')) return 'check';
  if (san.startsWith('O-O')) return 'castle';
  if (san.includes('=')) return 'promote';
  if (san.includes('x')) return 'capture';
  return 'move';
}
