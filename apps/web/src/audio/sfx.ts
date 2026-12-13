export type SoundName =
  | 'click'
  | 'move'
  | 'attack'
  | 'power'
  | 'cleave'
  | 'defend'
  | 'heal'
  | 'hit'
  | 'victory'
  | 'defeat'
  | 'error';

export type AmbientMood = 'plains' | 'forest' | 'hills' | 'water' | 'mountain';

const STORAGE_KEY = 'hexrealms.sfx.muted';
let context: AudioContext | null = null;
let muted = readMuted();
let ambient: { gain: GainNode; oscillators: OscillatorNode[] } | null = null;
let ambientMood: AmbientMood = 'plains';

const MOOD_FREQUENCIES: Record<AmbientMood, readonly [number, number, number]> = {
  plains: [55, 82.5, 110],
  forest: [49, 73.5, 98],
  hills: [58, 87, 116],
  water: [44, 66, 88],
  mountain: [65.5, 98, 131],
};

function readMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  context ??= new Ctor();
  return context;
}

function tone(
  ctx: AudioContext,
  frequency: number,
  duration: number,
  type: OscillatorType,
  gainValue: number,
  delay = 0,
): void {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + delay;
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(Math.max(40, frequency), start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

function startAmbient(ctx: AudioContext): void {
  if (ambient || muted) return;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.008, ctx.currentTime + 2);
  gain.connect(ctx.destination);
  const frequencies = MOOD_FREQUENCIES[ambientMood];
  const oscillators = frequencies.map((frequency, index) => {
    const oscillator = ctx.createOscillator();
    oscillator.type = index === 2 ? 'sine' : 'triangle';
    oscillator.frequency.setValueAtTime(frequency, ctx.currentTime);
    oscillator.connect(gain);
    oscillator.start();
    return oscillator;
  });
  ambient = { gain, oscillators };
}

export function setAmbientMood(mood: AmbientMood): void {
  ambientMood = mood;
  if (!ambient || !context) return;
  const now = context.currentTime;
  const frequencies = MOOD_FREQUENCIES[mood];
  ambient.oscillators.forEach((oscillator, index) => {
    const target = frequencies[index];
    if (target) oscillator.frequency.setTargetAtTime(target, now, 0.8);
  });
}

export function startAmbientAudio(): void {
  if (muted) return;
  const ctx = audioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();
  startAmbient(ctx);
}

function stopAmbient(): void {
  if (!ambient) return;
  const current = ambient;
  ambient = null;
  current.gain.gain.cancelScheduledValues(context?.currentTime ?? 0);
  current.gain.gain.setValueAtTime(0.0001, context?.currentTime ?? 0);
  for (const oscillator of current.oscillators) {
    try {
      oscillator.stop();
    } catch {
      // already stopped
    }
  }
  current.gain.disconnect();
}

export function isSoundMuted(): boolean {
  return muted;
}

export function setSoundMuted(value: boolean): void {
  muted = value;
  try {
    window.localStorage.setItem(STORAGE_KEY, value ? '1' : '0');
  } catch {
    // storage may be unavailable in private mode
  }
  if (value) {
    stopAmbient();
  } else if (context) {
    startAmbient(context);
  }
}

export function playSound(name: SoundName): void {
  if (muted) return;
  const ctx = audioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();
  startAmbient(ctx);
  switch (name) {
    case 'click':
      tone(ctx, 520, 0.045, 'triangle', 0.03);
      break;
    case 'move':
      tone(ctx, 320, 0.05, 'sine', 0.035);
      break;
    case 'attack':
      tone(ctx, 190, 0.11, 'sawtooth', 0.06);
      tone(ctx, 130, 0.12, 'triangle', 0.04);
      break;
    case 'power':
      tone(ctx, 150, 0.18, 'square', 0.055);
      tone(ctx, 90, 0.2, 'sawtooth', 0.045);
      break;
    case 'cleave':
      tone(ctx, 260, 0.13, 'sawtooth', 0.05);
      tone(ctx, 170, 0.15, 'square', 0.04);
      break;
    case 'defend':
      tone(ctx, 300, 0.13, 'triangle', 0.04);
      break;
    case 'heal':
      tone(ctx, 480, 0.12, 'sine', 0.04);
      tone(ctx, 720, 0.16, 'sine', 0.03, 0.08);
      break;
    case 'hit':
      tone(ctx, 105, 0.08, 'triangle', 0.07);
      break;
    case 'victory':
      [523, 659, 784].forEach((frequency, index) =>
        tone(ctx, frequency, 0.18, 'triangle', 0.045, index * 0.1),
      );
      break;
    case 'defeat':
      [220, 180, 140].forEach((frequency, index) =>
        tone(ctx, frequency, 0.22, 'sawtooth', 0.04, index * 0.12),
      );
      break;
    case 'error':
      tone(ctx, 130, 0.12, 'square', 0.035);
      break;
  }
}
