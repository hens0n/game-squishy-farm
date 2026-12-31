/** Cozy Web Audio SFX — warm low-pass filtered tones with limiter. */

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let limiter: DynamicsCompressorNode | null = null;
let warmthFilter: BiquadFilterNode | null = null;
let enabled = true;
let volume = 0.85;
let suspendTimer: number | null = null;
const activeNodes = new Set<OscillatorNode>();

function ensureGraph(): AudioContext | null {
  if (!enabled) return null;
  try {
    if (!ctx) {
      ctx = new AudioContext();
      warmthFilter = ctx.createBiquadFilter();
      warmthFilter.type = 'lowpass';
      warmthFilter.frequency.value = 2600;
      warmthFilter.Q.value = 0.65;

      limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -14;
      limiter.knee.value = 18;
      limiter.ratio.value = 6;
      limiter.attack.value = 0.005;
      limiter.release.value = 0.12;

      masterGain = ctx.createGain();
      masterGain.gain.value = enabled ? volume : 0;

      warmthFilter.connect(limiter);
      limiter.connect(masterGain);
      masterGain.connect(ctx.destination);
    }
    if (suspendTimer !== null) {
      window.clearTimeout(suspendTimer);
      suspendTimer = null;
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export function setSoundEnabled(on: boolean): void {
  enabled = on;
  if (!ctx || !masterGain) return;
  const now = ctx.currentTime;
  if (!on) {
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(0, now, 0.02);
    for (const osc of activeNodes) {
      try {
        osc.stop(now + 0.06);
      } catch {
        // already stopped
      }
    }
    activeNodes.clear();
    if (suspendTimer !== null) window.clearTimeout(suspendTimer);
    suspendTimer = window.setTimeout(() => {
      if (!enabled && ctx && ctx.state === 'running') {
        void ctx.suspend();
      }
      suspendTimer = null;
    }, 100);
  } else {
    if (suspendTimer !== null) {
      window.clearTimeout(suspendTimer);
      suspendTimer = null;
    }
    if (ctx.state === 'suspended') void ctx.resume();
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(volume, now, 0.025);
  }
}

export function isSoundEnabled(): boolean {
  return enabled;
}

export function setSoundVolume(v: number): void {
  volume = Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0.85));
  if (ctx && masterGain && enabled) {
    const now = ctx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(volume, now, 0.02);
  }
}

export function getSoundVolume(): number {
  return volume;
}

function tone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  gain = 0.08,
  when = 0,
  endFreq?: number,
): void {
  const c = ensureGraph();
  if (!c || !warmthFilter) return;
  const t0 = c.currentTime + when;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type === 'square' || type === 'sawtooth' ? 'triangle' : type;
  osc.frequency.setValueAtTime(Math.max(40, freq), t0);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + duration);
  }
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.016);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(g);
  g.connect(warmthFilter);
  activeNodes.add(osc);
  osc.onended = () => {
    activeNodes.delete(osc);
    osc.disconnect();
    g.disconnect();
  };
  osc.start(t0);
  osc.stop(t0 + duration + 0.03);
}

export const Sfx = {
  click() {
    tone(520, 0.055, 'triangle', 0.06, 0, 580);
  },
  craft() {
    // Tactile squishy boop + cozy chime
    tone(290, 0.11, 'sine', 0.09, 0, 520);
    tone(392, 0.12, 'sine', 0.07, 0.07);
    tone(523, 0.14, 'triangle', 0.06, 0.14);
    tone(659, 0.2, 'sine', 0.055, 0.22);
  },
  pet() {
    // Cute pitch-bent tactile squish boop
    tone(380, 0.09, 'sine', 0.085, 0, 620);
    tone(660, 0.11, 'sine', 0.06, 0.06, 880);
  },
  breed() {
    tone(440, 0.11, 'triangle', 0.065, 0);
    tone(554, 0.11, 'triangle', 0.065, 0.08);
    tone(659, 0.14, 'sine', 0.065, 0.16);
    tone(880, 0.24, 'sine', 0.06, 0.25, 920);
  },
  gather() {
    // Soft plucked marimba-like pop
    tone(330, 0.08, 'triangle', 0.065, 0, 390);
    tone(440, 0.1, 'sine', 0.055, 0.065, 495);
  },
  sell() {
    // Cheerful ascending sparkle chime (523 -> 659 -> 784 Hz)
    tone(523, 0.09, 'sine', 0.065, 0);
    tone(659, 0.11, 'sine', 0.065, 0.075);
    tone(784, 0.18, 'triangle', 0.06, 0.15);
  },
  order() {
    // Gift bell fanfare
    tone(587, 0.09, 'sine', 0.065, 0);
    tone(784, 0.1, 'sine', 0.065, 0.07);
    tone(1046, 0.22, 'triangle', 0.06, 0.14);
  },
  stamp() {
    // Twinkling album discovery
    tone(659, 0.08, 'sine', 0.06, 0);
    tone(880, 0.1, 'sine', 0.06, 0.06);
    tone(1175, 0.2, 'sine', 0.05, 0.12);
  },
  upgrade() {
    tone(494, 0.09, 'sine', 0.06, 0);
    tone(659, 0.1, 'triangle', 0.06, 0.08);
    tone(784, 0.18, 'sine', 0.065, 0.16);
  },
  quest() {
    tone(587, 0.1, 'sine', 0.065, 0);
    tone(784, 0.12, 'sine', 0.065, 0.09);
    tone(988, 0.22, 'triangle', 0.055, 0.18);
  },
  celebrate() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((f, i) => tone(f, 0.18, 'triangle', 0.058, i * 0.08));
  },
  error() {
    // Gentle warm boop (no harsh sawtooth)
    tone(240, 0.14, 'triangle', 0.06, 0, 175);
  },
  day() {
    tone(349, 0.13, 'sine', 0.055, 0);
    tone(440, 0.2, 'sine', 0.05, 0.1);
  },
  sleep() {
    // Soft lullaby descent
    tone(523, 0.14, 'sine', 0.05, 0);
    tone(440, 0.16, 'sine', 0.045, 0.11);
    tone(349, 0.24, 'sine', 0.04, 0.23);
  },
  ui() {
    tone(480, 0.05, 'triangle', 0.045, 0, 520);
  },
};
