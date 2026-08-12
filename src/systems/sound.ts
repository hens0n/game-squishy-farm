/** Lightweight Web Audio SFX — no asset files needed. */

let ctx: AudioContext | null = null;
let enabled = true;

function getCtx(): AudioContext | null {
  if (!enabled) return null;
  try {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export function setSoundEnabled(on: boolean): void {
  enabled = on;
  if (!on && ctx) void ctx.suspend();
  if (on && ctx?.state === 'suspended') void ctx.resume();
}

export function isSoundEnabled(): boolean {
  return enabled;
}

function tone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  gain = 0.08,
  when = 0,
): void {
  const c = getCtx();
  if (!c) return;
  const t0 = c.currentTime + when;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(g);
  g.connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

export const Sfx = {
  click() {
    tone(520, 0.06, 'triangle', 0.05);
  },
  craft() {
    tone(392, 0.1, 'sine', 0.07);
    tone(523, 0.12, 'sine', 0.06, 0.08);
    tone(659, 0.18, 'triangle', 0.05, 0.16);
  },
  pet() {
    tone(660, 0.08, 'sine', 0.06);
    tone(880, 0.12, 'sine', 0.05, 0.07);
  },
  breed() {
    tone(440, 0.1, 'triangle', 0.06);
    tone(554, 0.1, 'triangle', 0.06, 0.09);
    tone(659, 0.14, 'triangle', 0.06, 0.18);
    tone(880, 0.2, 'sine', 0.05, 0.28);
  },
  gather() {
    tone(300, 0.08, 'square', 0.03);
    tone(360, 0.1, 'square', 0.025, 0.06);
  },
  sell() {
    tone(523, 0.08, 'sine', 0.05);
    tone(392, 0.14, 'triangle', 0.05, 0.1);
  },
  upgrade() {
    tone(494, 0.08, 'sine', 0.05);
    tone(740, 0.16, 'triangle', 0.06, 0.1);
  },
  quest() {
    tone(587, 0.1, 'sine', 0.06);
    tone(784, 0.12, 'sine', 0.06, 0.1);
    tone(988, 0.2, 'triangle', 0.05, 0.2);
  },
  celebrate() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((f, i) => tone(f, 0.16, 'triangle', 0.055, i * 0.08));
  },
  error() {
    tone(180, 0.14, 'sawtooth', 0.04);
  },
  day() {
    tone(349, 0.12, 'sine', 0.05);
    tone(440, 0.18, 'sine', 0.04, 0.1);
  },
  ui() {
    tone(480, 0.05, 'triangle', 0.04);
  },
};
