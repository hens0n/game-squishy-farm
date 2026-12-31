/** Cozy Web Audio SFX + gentle procedural kalimba/nature music with limiter. */

import type { Species } from '../data/types';

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let musicGain: GainNode | null = null;
let limiter: DynamicsCompressorNode | null = null;
let warmthFilter: BiquadFilterNode | null = null;
let enabled = true;
let musicEnabled = true;
let musicRunning = false;
let isNightAmbient = false;
let musicTimer: number | null = null;
let musicStep = 0;
let volume = 0.85;
let suspendTimer: number | null = null;
const activeNodes = new Set<OscillatorNode>();

// Cozy C-major pentatonic music-box motif (gentle & lullaby-like for kids)
const DAY_NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 783.99, 659.25];
const NIGHT_NOTES = [392.0, 440.0, 523.25, 659.25, 523.25, 440.0, 329.63, 392.0];
const BASS_NOTES = [261.63, 220.0, 174.61, 196.0];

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

      musicGain = ctx.createGain();
      musicGain.gain.value = musicEnabled ? 0.34 : 0;

      musicGain.connect(warmthFilter);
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

function scheduleMusicTick(): void {
  if (!musicRunning || !enabled || !musicEnabled) return;
  const c = ensureGraph();
  if (!c || !musicGain || c.state !== 'running') {
    musicTimer = window.setTimeout(scheduleMusicTick, 900);
    return;
  }

  const now = c.currentTime;
  const notes = isNightAmbient ? NIGHT_NOTES : DAY_NOTES;
  const step = musicStep++;

  // Soft kalimba pluck
  if (step % 2 === 0 || Math.random() < 0.55) {
    const f = notes[(step + Math.floor(Math.random() * 2)) % notes.length]!;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(isNightAmbient ? 0.045 : 0.055, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
    osc.connect(g);
    g.connect(musicGain);
    activeNodes.add(osc);
    osc.onended = () => {
      activeNodes.delete(osc);
      osc.disconnect();
      g.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.95);
  }

  // Warm bass pulse every 4 beats
  if (step % 4 === 0) {
    const bf = BASS_NOTES[(step / 4) % BASS_NOTES.length]!;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(bf, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.045, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);
    osc.connect(g);
    g.connect(musicGain);
    activeNodes.add(osc);
    osc.onended = () => {
      activeNodes.delete(osc);
      osc.disconnect();
      g.disconnect();
    };
    osc.start(now);
    osc.stop(now + 1.5);
  }

  // Occasional soft bird chirp (day) or cricket double-trill (night)
  if (step % 7 === 3 && Math.random() < 0.45) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    if (isNightAmbient) {
      osc.frequency.setValueAtTime(2150, now + 0.15);
      osc.frequency.setValueAtTime(2220, now + 0.22);
      g.gain.setValueAtTime(0.0001, now + 0.14);
      g.gain.exponentialRampToValueAtTime(0.014, now + 0.17);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      osc.connect(g);
      g.connect(musicGain);
      activeNodes.add(osc);
      osc.onended = () => {
        activeNodes.delete(osc);
        osc.disconnect();
        g.disconnect();
      };
      osc.start(now + 0.14);
      osc.stop(now + 0.38);
    } else {
      osc.frequency.setValueAtTime(1480, now + 0.12);
      osc.frequency.exponentialRampToValueAtTime(1920, now + 0.22);
      osc.frequency.exponentialRampToValueAtTime(1620, now + 0.31);
      g.gain.setValueAtTime(0.0001, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.022, now + 0.15);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      osc.connect(g);
      g.connect(musicGain);
      activeNodes.add(osc);
      osc.onended = () => {
        activeNodes.delete(osc);
        osc.disconnect();
        g.disconnect();
      };
      osc.start(now + 0.12);
      osc.stop(now + 0.36);
    }
  }

  const nextMs = isNightAmbient ? 1050 : 760;
  musicTimer = window.setTimeout(scheduleMusicTick, nextMs);
}

export function setMusicEnabled(on: boolean): void {
  musicEnabled = on;
  if (ctx && musicGain) {
    const now = ctx.currentTime;
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setTargetAtTime(on && enabled ? 0.34 : 0, now, 0.08);
  }
  if (on && enabled && musicRunning && musicTimer === null) {
    musicTimer = window.setTimeout(scheduleMusicTick, 500);
  } else if (!on && musicTimer !== null) {
    window.clearTimeout(musicTimer);
    musicTimer = null;
  }
}

export function setMusicNight(night: boolean): void {
  isNightAmbient = night;
}

export function startAmbientMusic(): void {
  musicRunning = true;
  if (!enabled || !musicEnabled) return;
  if (musicTimer !== null) return;
  musicTimer = window.setTimeout(scheduleMusicTick, 650);
}

export function stopAmbientMusic(): void {
  musicRunning = false;
  if (musicTimer !== null) {
    window.clearTimeout(musicTimer);
    musicTimer = null;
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
    if (musicGain) {
      musicGain.gain.cancelScheduledValues(now);
      musicGain.gain.setTargetAtTime(musicEnabled ? 0.34 : 0, now, 0.05);
    }
    if (musicRunning && musicEnabled && musicTimer === null) {
      musicTimer = window.setTimeout(scheduleMusicTick, 500);
    }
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
  footstep() {
    // Soft plush grass tap
    const pitch = 155 + Math.random() * 45;
    tone(pitch, 0.045, 'triangle', 0.024, 0, pitch * 0.72);
  },
  fluffPop() {
    // Airy cotton puff pop + sparkle chime
    tone(420, 0.075, 'sine', 0.075, 0, 740);
    tone(880, 0.12, 'triangle', 0.045, 0.05, 1120);
  },
  whistle() {
    // Friendly two-note farm whistle calling squishies over!
    tone(784, 0.13, 'sine', 0.065, 0, 1046);
    tone(988, 0.18, 'sine', 0.065, 0.14, 1318);
  },
  eggTap(step: number) {
    const base = 360 + step * 110;
    tone(base, 0.08, 'triangle', 0.075, 0, base * 1.35);
    tone(base * 1.5, 0.07, 'sine', 0.045, 0.04);
  },
  treatMunch() {
    tone(320, 0.06, 'triangle', 0.06, 0, 460);
    tone(380, 0.06, 'triangle', 0.06, 0.09, 520);
    tone(660, 0.14, 'sine', 0.055, 0.17, 880);
  },
  bounce() {
    tone(220, 0.09, 'sine', 0.05, 0, 410);
  },
  shutter() {
    tone(920, 0.04, 'triangle', 0.05, 0, 420);
    tone(1320, 0.07, 'sine', 0.045, 0.05);
  },
  speciesVoice(species: Species) {
    if (species === 'blob') {
      // Bouncy mochi boing
      tone(340, 0.12, 'sine', 0.08, 0, 620);
      tone(580, 0.08, 'sine', 0.05, 0.09, 480);
    } else if (species === 'bunny') {
      // Tiny double squeak
      tone(820, 0.06, 'sine', 0.06, 0, 1180);
      tone(920, 0.07, 'sine', 0.06, 0.08, 1280);
    } else if (species === 'cat') {
      // Sweet rising-falling meow
      tone(560, 0.11, 'triangle', 0.065, 0, 860);
      tone(860, 0.14, 'sine', 0.055, 0.1, 640);
    } else if (species === 'bear') {
      // Cozy warm low hum
      tone(210, 0.13, 'triangle', 0.075, 0, 270);
      tone(250, 0.14, 'sine', 0.06, 0.1, 220);
    } else if (species === 'star') {
      // Twinkling bell arpeggio
      tone(880, 0.08, 'sine', 0.055, 0);
      tone(1175, 0.09, 'sine', 0.055, 0.05);
      tone(1568, 0.16, 'sine', 0.045, 0.1);
    } else if (species === 'fox') {
      // Playful yip-yip
      tone(660, 0.07, 'triangle', 0.065, 0, 1020);
      tone(740, 0.08, 'triangle', 0.06, 0.09, 1100);
    } else if (species === 'owl') {
      // Gentle hoot-hoot fifth
      tone(523, 0.11, 'sine', 0.07, 0, 495);
      tone(392, 0.18, 'sine', 0.07, 0.14, 370);
    } else if (species === 'pig') {
      // Cute bouncy oink-oink
      tone(260, 0.07, 'triangle', 0.075, 0, 390);
      tone(290, 0.08, 'triangle', 0.075, 0.09, 430);
    }
  },
};
