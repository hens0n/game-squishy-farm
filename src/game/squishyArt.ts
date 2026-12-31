import * as THREE from 'three';
import { COLOR_HEX } from '../data/catalog';
import type { AccessoryId, ColorId, PatternId, Species } from '../data/types';

export type SquishyMood = 'normal' | 'happy' | 'blink' | 'sleepy' | 'sad';

interface ColorPalette {
  base: string;
  light: string;
  shade: string;
  accent: string;
  pattern: string;
  rim: string;
}

const RAINBOW_STOPS: readonly { pos: number; color: string }[] = [
  { pos: 0.0, color: '#ff8ec8' },
  { pos: 0.2, color: '#ffcf7d' },
  { pos: 0.4, color: '#fff082' },
  { pos: 0.6, color: '#7ff2c9' },
  { pos: 0.8, color: '#84d0ff' },
  { pos: 1.0, color: '#c8a2ff' },
];

function hexToRgb(hex: number): { r: number; g: number; b: number } {
  return {
    r: (hex >> 16) & 255,
    g: (hex >> 8) & 255,
    b: hex & 255,
  };
}

function rgbCss(r: number, g: number, b: number, a = 1): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return a >= 1 ? `rgb(${cr},${cg},${cb})` : `rgba(${cr},${cg},${cb},${a})`;
}

function mixRgb(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number },
  t: number,
): { r: number; g: number; b: number } {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

function getPalette(color: ColorId): ColorPalette {
  if (color === 'rainbow') {
    return {
      base: '#ffd8ef',
      light: '#fff9fc',
      shade: '#d9b5ea',
      accent: '#fff5b8',
      pattern: 'rgba(255,255,255,0.68)',
      rim: 'rgba(110,60,120,0.42)',
    };
  }
  const rgb = hexToRgb(COLOR_HEX[color]);
  const white = { r: 255, g: 252, b: 248 };
  const deep = { r: 108, g: 68, b: 96 };
  const light = mixRgb(rgb, white, 0.56);
  const shade = mixRgb(rgb, deep, 0.24);
  const pattern = color === 'cream'
    ? 'rgba(255,186,204,0.52)'
    : 'rgba(255,255,255,0.56)';
  const accent = color === 'cream'
    ? '#ffe2d6'
    : rgbCss(
        mixRgb(rgb, white, 0.35).r,
        mixRgb(rgb, white, 0.35).g,
        mixRgb(rgb, white, 0.35).b,
      );
  return {
    base: rgbCss(rgb.r, rgb.g, rgb.b),
    light: rgbCss(light.r, light.g, light.b),
    shade: rgbCss(shade.r, shade.g, shade.b),
    accent,
    pattern,
    rim: rgbCss(deep.r, deep.g, deep.b, 0.42),
  };
}

function makeRainbowLinear(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const s of RAINBOW_STOPS) g.addColorStop(s.pos, s.color);
  return g;
}

/** Smoothly wrapping horizontal rainbow gradient for 3D body UVs (u=0 meets u=1 seamlessly). */
function makeSeamlessRainbow(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): CanvasGradient {
  const g = ctx.createLinearGradient(0, h * 0.1, w, h * 0.9);
  g.addColorStop(0.0, '#ff7fc2');
  g.addColorStop(0.16, '#ffb86f');
  g.addColorStop(0.32, '#ffe866');
  g.addColorStop(0.5, '#68ecc0');
  g.addColorStop(0.68, '#6ccaff');
  g.addColorStop(0.84, '#be96ff');
  g.addColorStop(1.0, '#ff7fc2');
  return g;
}

// ── Shared Vector Shape Primitives ─────────────────────────────────────────

function traceHeart(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
): void {
  const s = size * 0.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.92);
  ctx.bezierCurveTo(cx - s * 1.45, cy + s * 0.08, cx - s * 1.18, cy - s * 1.05, cx, cy - s * 0.36);
  ctx.bezierCurveTo(cx + s * 1.18, cy - s * 1.05, cx + s * 1.45, cy + s * 0.08, cx, cy + s * 0.92);
  ctx.closePath();
}

function drawFourPointSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rOuter: number,
  rInner: number,
  fill: string,
  stroke?: string,
  lineWidth = 0,
): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? rOuter : rInner;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke && lineWidth > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

function drawSwirl(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  maxR: number,
  stroke: string,
  lineWidth: number,
): void {
  ctx.save();
  ctx.beginPath();
  const turns = 2.15;
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * Math.PI * 2 * turns;
    const r = t * maxR;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

function roundBodyPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): void {
  // Slightly wider plump mochi silhouette (cute soft-flat base, round cheeks)
  ctx.beginPath();
  ctx.moveTo(cx, cy - ry);
  ctx.bezierCurveTo(
    cx + rx * 0.72,
    cy - ry,
    cx + rx * 1.04,
    cy - ry * 0.25,
    cx + rx,
    cy + ry * 0.36,
  );
  ctx.bezierCurveTo(
    cx + rx * 0.94,
    cy + ry * 0.92,
    cx + rx * 0.48,
    cy + ry,
    cx,
    cy + ry,
  );
  ctx.bezierCurveTo(
    cx - rx * 0.48,
    cy + ry,
    cx - rx * 0.94,
    cy + ry * 0.92,
    cx - rx,
    cy + ry * 0.36,
  );
  ctx.bezierCurveTo(
    cx - rx * 1.04,
    cy - ry * 0.25,
    cx - rx * 0.72,
    cy - ry,
    cx,
    cy - ry,
  );
  ctx.closePath();
}

// ── Shared Pattern Drawing ─────────────────────────────────────────────────

function drawPatternMotifs2D(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  pattern: PatternId,
  palette: ColorPalette,
  isRainbow: boolean,
): void {
  if (pattern === 'solid') return;

  ctx.save();
  roundBodyPath(ctx, cx, cy, rx, ry);
  ctx.clip();

  if (pattern === 'spots') {
    ctx.fillStyle = palette.pattern;
    const spots: readonly [number, number, number][] = [
      [-0.64, -0.34, 22],
      [0.64, -0.28, 20],
      [-0.78, 0.22, 24],
      [0.74, 0.32, 26],
      [-0.36, 0.68, 20],
      [0.32, 0.72, 18],
      [0.08, -0.66, 17],
      [-0.44, -0.64, 15],
      [0.48, -0.62, 14],
    ];
    for (const [ox, oy, rad] of spots) {
      ctx.beginPath();
      ctx.arc(cx + ox * rx, cy + oy * ry, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pattern === 'stripes') {
    ctx.strokeStyle = isRainbow ? 'rgba(255,255,255,0.45)' : palette.pattern;
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    for (const oy of [-0.52, -0.1, 0.34, 0.74]) {
      ctx.beginPath();
      ctx.moveTo(cx - rx * 1.15, cy + (oy - 0.08) * ry);
      ctx.quadraticCurveTo(cx, cy + (oy + 0.08) * ry, cx + rx * 1.15, cy + (oy - 0.08) * ry);
      ctx.stroke();
    }
  } else if (pattern === 'hearts') {
    const heartFill = isRainbow ? 'rgba(255,255,255,0.72)' : 'rgba(255,240,246,0.72)';
    const hearts: readonly [number, number, number, number][] = [
      [-0.66, -0.32, 28, -0.22],
      [0.66, -0.28, 26, 0.22],
      [-0.58, 0.56, 26, 0.14],
      [0.56, 0.6, 28, -0.18],
      [0.0, -0.72, 22, 0],
    ];
    for (const [ox, oy, sz, rot] of hearts) {
      ctx.save();
      ctx.translate(cx + ox * rx, cy + oy * ry);
      ctx.rotate(rot);
      traceHeart(ctx, 0, 0, sz);
      ctx.fillStyle = heartFill;
      ctx.fill();
      ctx.restore();
    }
  } else if (pattern === 'swirls') {
    const swirlCol = isRainbow ? 'rgba(255,255,255,0.68)' : palette.pattern;
    const swirls: readonly [number, number, number][] = [
      [-0.62, -0.26, 22],
      [0.62, -0.24, 21],
      [-0.52, 0.58, 20],
      [0.54, 0.58, 22],
      [0.0, -0.68, 16],
    ];
    for (const [ox, oy, r] of swirls) {
      drawSwirl(ctx, cx + ox * rx, cy + oy * ry, r, swirlCol, 5.5);
    }
  } else if (pattern === 'sparkle') {
    const stars: readonly [number, number, number][] = [
      [-0.66, -0.38, 22],
      [0.66, -0.34, 20],
      [-0.72, 0.42, 16],
      [0.7, 0.48, 18],
      [-0.28, -0.72, 15],
      [0.32, -0.68, 16],
      [0.04, 0.72, 18],
    ];
    for (const [ox, oy, r] of stars) {
      drawFourPointSparkle(
        ctx,
        cx + ox * rx,
        cy + oy * ry,
        r,
        r * 0.32,
        'rgba(255,248,180,0.92)',
        'rgba(255,200,80,0.55)',
        2,
      );
    }
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [ox, oy, rad] of [
      [-0.45, -0.5, 4.5],
      [0.44, -0.46, 4.5],
      [-0.42, 0.68, 4],
      [0.46, 0.7, 4.5],
    ] as const) {
      ctx.beginPath();
      ctx.arc(cx + ox * rx, cy + oy * ry, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

// ── Shared Expressive Face Renderer ────────────────────────────────────────

interface FaceOptions {
  eyeSpread?: number;
  eyeY?: number;
  eyeW?: number;
  eyeH?: number;
  mouthY?: number;
  mouthScale?: number;
  mouthStyle?: 'smile' | 'cat' | 'tiny' | 'none';
  blush?: boolean;
  blushSpreadOffset?: number;
  blushYOffset?: number;
  blushW?: number;
  blushH?: number;
  brows?: boolean;
  mood?: SquishyMood;
  inkColor?: string;
}

function drawFace(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  opts: FaceOptions = {},
): void {
  const spread = opts.eyeSpread ?? 34;
  const eyeY = cy + (opts.eyeY ?? 4);
  const ew = opts.eyeW ?? 11;
  const eh = opts.eyeH ?? 14;
  const mood = opts.mood ?? 'normal';
  const ink = opts.inkColor ?? '#341e36';
  const mScale = opts.mouthScale ?? 1;
  const mouthY = opts.mouthY ?? eyeY + 22;

  // Blush cheeks
  if (opts.blush !== false) {
    const bx = spread + (opts.blushSpreadOffset ?? 22);
    const by = eyeY + (opts.blushYOffset ?? 16);
    const bw = opts.blushW ?? 18;
    const bh = opts.blushH ?? 11;
    const blushAlpha = mood === 'happy' ? 0.56 : 0.4;
    ctx.fillStyle = `rgba(255,116,156,${blushAlpha})`;
    ctx.beginPath();
    ctx.ellipse(cx - bx, by, bw, bh, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + bx, by, bw, bh, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyes by mood
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawOpenEye = (ex: number, sadTilt = 0) => {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, ew, eh, sadTilt, 0, Math.PI * 2);
    ctx.fill();

    // Pure white crisp catchlights (never darkened!)
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - ew * 0.28, eyeY - eh * 0.3, Math.max(2.6, ew * 0.36), 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + ew * 0.24, eyeY + eh * 0.24, Math.max(1.5, ew * 0.18), 0, Math.PI * 2);
    ctx.fill();
  };

  if (mood === 'happy') {
    ctx.lineWidth = Math.max(4, ew * 0.42);
    for (const side of [-1, 1]) {
      const ex = cx + side * spread;
      ctx.beginPath();
      ctx.arc(ex, eyeY + eh * 0.25, ew * 1.15, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    }
  } else if (mood === 'blink') {
    ctx.lineWidth = Math.max(3.6, ew * 0.36);
    for (const side of [-1, 1]) {
      const ex = cx + side * spread;
      ctx.beginPath();
      ctx.arc(ex, eyeY - eh * 0.25, ew * 1.05, Math.PI * 0.16, Math.PI * 0.84);
      ctx.stroke();
    }
  } else if (mood === 'sleepy') {
    ctx.lineWidth = Math.max(3.6, ew * 0.36);
    for (const side of [-1, 1]) {
      const ex = cx + side * spread;
      ctx.beginPath();
      ctx.moveTo(ex - ew * 0.98, eyeY + 1);
      ctx.quadraticCurveTo(ex, eyeY + eh * 0.42, ex + ew * 0.98, eyeY + 1);
      ctx.stroke();
    }
  } else if (mood === 'sad') {
    drawOpenEye(cx - spread, -0.1);
    drawOpenEye(cx + spread, 0.1);
    // Gentle worried downturned brows
    ctx.strokeStyle = 'rgba(72,38,68,0.62)';
    ctx.lineWidth = Math.max(3.2, ew * 0.34);
    for (const side of [-1, 1]) {
      const ex = cx + side * spread;
      ctx.beginPath();
      ctx.moveTo(ex - side * ew * 0.8, eyeY - eh - 9);
      ctx.lineTo(ex + side * ew * 1.0, eyeY - eh - 3);
      ctx.stroke();
    }
  } else {
    drawOpenEye(cx - spread);
    drawOpenEye(cx + spread);
  }

  // Optional cute brows (when not already drawn for sad)
  if (opts.brows && mood !== 'sad') {
    ctx.strokeStyle = 'rgba(84,46,66,0.48)';
    ctx.lineWidth = Math.max(3, ew * 0.3);
    for (const side of [-1, 1]) {
      const ex = cx + side * spread;
      ctx.beginPath();
      ctx.moveTo(ex - ew * 0.85, eyeY - eh - 7);
      ctx.quadraticCurveTo(ex, eyeY - eh - 13, ex + ew * 0.85, eyeY - eh - 7);
      ctx.stroke();
    }
  }

  // Mouth
  const mouthStyle = opts.mouthStyle ?? 'smile';
  if (mouthStyle === 'none') return;

  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = Math.max(3.2, 4.2 * mScale);

  if (mood === 'happy') {
    // Joyful open smile with soft rosy tongue
    const mw = 17 * mScale;
    const mh = 13 * mScale;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - mw, mouthY - 2 * mScale);
    ctx.quadraticCurveTo(cx, mouthY + mh * 1.55, cx + mw, mouthY - 2 * mScale);
    ctx.closePath();
    ctx.fillStyle = '#e85f8c';
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(3, 3.8 * mScale);
    ctx.stroke();
    // Little pink tongue highlight
    ctx.fillStyle = '#ff9bb8';
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + mh * 0.58, mw * 0.48, mh * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (mood === 'sad') {
    ctx.beginPath();
    ctx.arc(cx, mouthY + 12 * mScale, 10 * mScale, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();
    return;
  }

  if (mood === 'sleepy') {
    ctx.beginPath();
    ctx.arc(cx, mouthY + 2 * mScale, 6 * mScale, Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();
    return;
  }

  if (mouthStyle === 'cat') {
    ctx.beginPath();
    ctx.moveTo(cx - 13 * mScale, mouthY);
    ctx.quadraticCurveTo(cx - 6.5 * mScale, mouthY + 9 * mScale, cx, mouthY + 1 * mScale);
    ctx.quadraticCurveTo(cx + 6.5 * mScale, mouthY + 9 * mScale, cx + 13 * mScale, mouthY);
    ctx.stroke();
  } else if (mouthStyle === 'tiny') {
    ctx.beginPath();
    ctx.arc(cx, mouthY - 2 * mScale, 7.5 * mScale, Math.PI * 0.2, Math.PI * 0.8);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(cx, mouthY - 4 * mScale, 15 * mScale, Math.PI * 0.16, Math.PI * 0.84);
    ctx.stroke();
  }
}

// ── 2D Species Portrait Renderer (Fixed Bugs, NO Baked Shadow!) ────────────

function drawSpecies2D(
  ctx: CanvasRenderingContext2D,
  species: Species,
  size: number,
  color: ColorId,
  pattern: PatternId,
  mood: SquishyMood,
): void {
  const palette = getPalette(color);
  const isRainbow = color === 'rainbow';
  const cx = size * 0.5;
  const cy = size * 0.57;
  const rx = size * 0.33;
  const ry = size * 0.295;
  const outline = palette.rim;
  const fillBody = (x0 = cx - rx, y0 = cy - ry, x1 = cx + rx, y1 = cy + ry): string | CanvasGradient => {
    if (isRainbow) return makeRainbowLinear(ctx, x0, y0, x1, y1);
    const g = ctx.createRadialGradient(
      cx - rx * 0.28,
      cy - ry * 0.38,
      size * 0.03,
      cx,
      cy + ry * 0.06,
      rx * 1.18,
    );
    g.addColorStop(0, palette.light);
    g.addColorStop(0.58, palette.base);
    g.addColorStop(1, palette.shade);
    return g;
  };

  // ── 1. Species extras BEHIND body ───────────────────────────────────────
  if (species === 'bunny') {
    for (const side of [-1, 1]) {
      const ex = cx + side * 66;
      const ey = cy - 134;
      const tilt = side * 0.22;
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(tilt);

      // Outer rounded floppy ear
      ctx.beginPath();
      ctx.ellipse(0, 0, 32, 78, 0, 0, Math.PI * 2);
      ctx.fillStyle = isRainbow ? makeRainbowLinear(ctx, -32, -78, 32, 78) : palette.base;
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 6;
      ctx.stroke();

      // Rotated inner pink ear cushion (matches outer ear angle!)
      ctx.beginPath();
      ctx.ellipse(0, 8, 16, 52, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,156,188,0.68)';
      ctx.fill();
      ctx.restore();
    }
  }

  if (species === 'cat') {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx + side * 114, cy - 68);
      ctx.quadraticCurveTo(cx + side * 124, cy - 156, cx + side * 98, cy - 166);
      ctx.quadraticCurveTo(cx + side * 52, cy - 132, cx + side * 26, cy - 92);
      ctx.closePath();
      ctx.fillStyle = isRainbow ? makeRainbowLinear(ctx, cx - 120, cy - 170, cx + 120, cy - 70) : palette.base;
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 6;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Inner pink triangle
      ctx.beginPath();
      ctx.moveTo(cx + side * 96, cy - 82);
      ctx.quadraticCurveTo(cx + side * 102, cy - 134, cx + side * 88, cy - 140);
      ctx.quadraticCurveTo(cx + side * 62, cy - 120, cx + side * 44, cy - 96);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,156,188,0.66)';
      ctx.fill();
      ctx.restore();
    }
  }

  if (species === 'fox') {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx + side * 116, cy - 64);
      ctx.quadraticCurveTo(cx + side * 144, cy - 158, cx + side * 112, cy - 178);
      ctx.quadraticCurveTo(cx + side * 56, cy - 138, cx + side * 22, cy - 92);
      ctx.closePath();
      ctx.fillStyle = isRainbow ? makeRainbowLinear(ctx, cx - 140, cy - 180, cx + 140, cy - 60) : palette.base;
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 6;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Cream inner fluff
      ctx.beginPath();
      ctx.moveTo(cx + side * 100, cy - 78);
      ctx.quadraticCurveTo(cx + side * 116, cy - 136, cx + side * 100, cy - 148);
      ctx.quadraticCurveTo(cx + side * 64, cy - 122, cx + side * 44, cy - 94);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,250,242,0.9)';
      ctx.fill();

      // Cozy dark ear tip
      ctx.beginPath();
      ctx.moveTo(cx + side * 118, cy - 140);
      ctx.quadraticCurveTo(cx + side * 126, cy - 168, cx + side * 112, cy - 178);
      ctx.quadraticCurveTo(cx + side * 90, cy - 162, cx + side * 80, cy - 142);
      ctx.closePath();
      ctx.fillStyle = 'rgba(82,48,66,0.58)';
      ctx.fill();
      ctx.restore();
    }
  }

  if (species === 'owl') {
    // Soft plump rounded feather tufts (NOT thin sticks!)
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(cx + side * 78, cy - 116);
      ctx.rotate(side * 0.48);
      ctx.beginPath();
      ctx.ellipse(0, 0, 22, 40, 0, 0, Math.PI * 2);
      ctx.fillStyle = isRainbow ? makeRainbowLinear(ctx, -22, -40, 22, 40) : palette.shade;
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 5.5;
      ctx.stroke();
      ctx.restore();

      // Plump side wing nubs peeking out
      ctx.save();
      ctx.translate(cx + side * (rx * 0.96), cy + 16);
      ctx.rotate(side * 0.25);
      ctx.beginPath();
      ctx.ellipse(0, 0, 24, 48, 0, 0, Math.PI * 2);
      ctx.fillStyle = palette.shade;
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 5.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  if (species === 'bear') {
    for (const side of [-1, 1]) {
      const ex = cx + side * 102;
      const ey = cy - 98;
      ctx.beginPath();
      ctx.arc(ex, ey, 40, 0, Math.PI * 2);
      ctx.fillStyle = isRainbow ? makeRainbowLinear(ctx, ex - 40, ey - 40, ex + 40, ey + 40) : palette.base;
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 6;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ex, ey + 3, 21, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,212,188,0.72)';
      ctx.fill();
    }
  }

  if (species === 'pig') {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(cx + side * 106, cy - 82);
      ctx.rotate(side * 0.52);
      ctx.beginPath();
      ctx.ellipse(0, 0, 28, 34, 0, 0, Math.PI * 2);
      ctx.fillStyle = isRainbow ? makeRainbowLinear(ctx, -28, -34, 28, 34) : palette.base;
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 4, 15, 20, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,156,184,0.62)';
      ctx.fill();
      ctx.restore();
    }
  }

  if (species === 'star') {
    // Plump soft side star tips peeking cleanly behind cheeks
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(cx + side * (rx * 0.96), cy - 8);
      ctx.rotate(side * 0.14);
      ctx.beginPath();
      ctx.ellipse(0, 0, 32, 26, 0, 0, Math.PI * 2);
      ctx.fillStyle = isRainbow ? makeRainbowLinear(ctx, -32, -26, 32, 26) : palette.base;
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 5.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  // ── 2. Main Mochi Body Fill + Pattern + Highlight + Outline ─────────────
  roundBodyPath(ctx, cx, cy, rx, ry);
  ctx.fillStyle = fillBody();
  ctx.fill();

  drawPatternMotifs2D(ctx, cx, cy, rx, ry, pattern, palette, isRainbow);

  // Soft glossy top-left highlight (clipped cleanly to body)
  ctx.save();
  roundBodyPath(ctx, cx, cy, rx, ry);
  ctx.clip();
  const hi = ctx.createRadialGradient(
    cx - rx * 0.34,
    cy - ry * 0.44,
    size * 0.01,
    cx - rx * 0.25,
    cy - ry * 0.32,
    rx * 0.72,
  );
  hi.addColorStop(0, 'rgba(255,255,255,0.62)');
  hi.addColorStop(0.55, 'rgba(255,255,255,0.16)');
  hi.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hi;
  ctx.fillRect(cx - rx * 1.1, cy - ry * 1.1, rx * 2.2, ry * 2.2);

  // Subtle bottom plush bounce shadow
  const low = ctx.createLinearGradient(0, cy + ry * 0.48, 0, cy + ry);
  low.addColorStop(0, 'rgba(80,40,70,0)');
  low.addColorStop(1, 'rgba(80,40,70,0.14)');
  ctx.fillStyle = low;
  ctx.fillRect(cx - rx * 1.1, cy + ry * 0.4, rx * 2.2, ry * 0.7);

  // Species forehead details (bao pleats centered strictly at -Math.PI * 0.5 on blob!)
  if (species === 'blob') {
    ctx.strokeStyle = 'rgba(130,86,98,0.34)';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    const pleatCount = 5;
    for (let i = 0; i < pleatCount; i++) {
      const a = -Math.PI * 0.5 + (i - (pleatCount - 1) / 2) * 0.28;
      const x0 = cx + Math.cos(a) * rx * 0.06;
      const y0 = cy - ry * 0.92;
      const x1 = cx + Math.cos(a) * rx * 0.52;
      const y1 = cy - ry * 0.56 + Math.abs(i - 2) * 10;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo((x0 + x1) * 0.5, y0 + 22, x1, y1);
      ctx.stroke();
    }
  } else if (species === 'cat') {
    ctx.strokeStyle = 'rgba(120,76,92,0.28)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    for (const dx of [-22, 0, 22]) {
      const h = dx === 0 ? 28 : 20;
      ctx.beginPath();
      ctx.moveTo(cx + dx, cy - ry * 0.86);
      ctx.lineTo(cx + dx, cy - ry * 0.86 + h);
      ctx.stroke();
    }
  } else if (species === 'fox') {
    // Soft cream V-sweep forehead & lower cheeks
    ctx.fillStyle = 'rgba(255,250,242,0.88)';
    ctx.beginPath();
    ctx.moveTo(cx - rx * 0.95, cy + ry * 0.28);
    ctx.quadraticCurveTo(cx - rx * 0.5, cy - ry * 0.04, cx, cy + ry * 0.16);
    ctx.quadraticCurveTo(cx + rx * 0.5, cy - ry * 0.04, cx + rx * 0.95, cy + ry * 0.28);
    ctx.lineTo(cx + rx, cy + ry);
    ctx.lineTo(cx - rx, cy + ry);
    ctx.closePath();
    ctx.fill();
  } else if (species === 'owl') {
    // Soft scalloped belly feather arcs
    ctx.strokeStyle = 'rgba(130,90,74,0.24)';
    ctx.lineWidth = 4.5;
    for (const row of [0, 1]) {
      const count = row === 0 ? 3 : 2;
      for (let i = 0; i < count; i++) {
        const fx = cx + (i - (count - 1) / 2) * 44;
        const fy = cy + 68 + row * 24;
        ctx.beginPath();
        ctx.arc(fx, fy, 16, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  // Body outline
  roundBodyPath(ctx, cx, cy, rx, ry);
  ctx.strokeStyle = outline;
  ctx.lineWidth = 7;
  ctx.stroke();

  // Tiny bao top pleat puff on blob
  if (species === 'blob') {
    ctx.fillStyle = palette.light;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(cx, cy - ry - 2, 18, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Soft tiny hair curl on pig
  if (species === 'pig') {
    ctx.strokeStyle = outline;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy - ry - 8, 12, Math.PI * 0.2, Math.PI * 1.65);
    ctx.stroke();
  }

  // ── 3. Species Front Features & Expressive Faces ────────────────────────
  if (species === 'bear') {
    // Cream muzzle drawn BEFORE drawFace() so the smile sits crisply on top!
    ctx.fillStyle = '#fff8f0';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 38, 42, 30, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(110,70,84,0.22)';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    drawFace(ctx, cx, cy - 2, {
      eyeSpread: 44,
      eyeY: -6,
      eyeW: 11,
      eyeH: 13,
      mouthY: cy + 44,
      mouthScale: 0.92,
      mouthStyle: 'cat',
      blushSpreadOffset: 30,
      blushYOffset: 24,
      mood,
    });

    // Dark glossy button nose on top of muzzle
    ctx.fillStyle = '#341e36';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 25, 11, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx - 3.5, cy + 22.5, 3.2, 2, -0.25, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (species === 'owl') {
    // Big warm cream eye discs
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#fff9ee';
      ctx.beginPath();
      ctx.ellipse(cx + side * 46, cy - 4, 42, 44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,84,64,0.24)';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    // NO mouth peeking beneath the beak!
    drawFace(ctx, cx, cy - 4, {
      eyeSpread: 46,
      eyeY: -4,
      eyeW: 16,
      eyeH: 18,
      mouthStyle: 'none',
      blush: false,
      mood,
    });
    // Rounded cute golden-orange beak
    ctx.fillStyle = '#ffaa4a';
    ctx.strokeStyle = 'rgba(120,66,30,0.45)';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy + 16);
    ctx.quadraticCurveTo(cx, cy + 10, cx + 14, cy + 16);
    ctx.quadraticCurveTo(cx + 4, cy + 40, cx, cy + 42);
    ctx.quadraticCurveTo(cx - 4, cy + 40, cx - 14, cy + 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    return;
  }

  if (species === 'pig') {
    // Projecting plump pink snout
    ctx.fillStyle = '#ffaac2';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 28, 38, 25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(110,50,76,0.34)';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Soft highlight on top of snout
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.ellipse(cx - 10, cy + 15, 14, 6, -0.15, 0, Math.PI * 2);
    ctx.fill();

    // Cute nostrils
    ctx.fillStyle = '#6c2e48';
    ctx.beginPath();
    ctx.ellipse(cx - 13, cy + 28, 6.5, 9, -0.08, 0, Math.PI * 2);
    ctx.ellipse(cx + 13, cy + 28, 6.5, 9, 0.08, 0, Math.PI * 2);
    ctx.fill();

    // Eyes cleanly above snout, tiny smile cleanly BELOW snout!
    drawFace(ctx, cx, cy - 16, {
      eyeSpread: 46,
      eyeY: -8,
      eyeW: 11,
      eyeH: 13,
      mouthY: cy + 70,
      mouthScale: 0.9,
      mouthStyle: 'tiny',
      blush: true,
      blushSpreadOffset: 30,
      blushYOffset: 24,
      mood,
    });
    return;
  }

  if (species === 'cat') {
    drawFace(ctx, cx, cy, {
      eyeSpread: 42,
      eyeY: -4,
      eyeW: 12,
      eyeH: 15,
      mouthY: cy + 28,
      mouthStyle: 'cat',
      blush: true,
      blushSpreadOffset: 22,
      blushYOffset: 20,
      mood,
    });
    // Whiskers pushed clearly OUTWARD beyond the blush cheeks!
    ctx.strokeStyle = 'rgba(72,42,66,0.5)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      const startX = cx + side * 88;
      for (const [dy, tilt] of [
        [-10, -8],
        [4, 0],
        [18, 9],
      ] as const) {
        ctx.beginPath();
        ctx.moveTo(startX, cy + 16 + dy * 0.65);
        ctx.quadraticCurveTo(
          cx + side * 124,
          cy + 14 + dy + tilt * 0.3,
          cx + side * 158,
          cy + 12 + dy + tilt,
        );
        ctx.stroke();
      }
    }
    return;
  }

  if (species === 'fox') {
    drawFace(ctx, cx, cy, {
      eyeSpread: 42,
      eyeY: -4,
      eyeW: 11,
      eyeH: 14,
      mouthY: cy + 36,
      mouthScale: 0.9,
      mouthStyle: 'cat',
      blush: true,
      blushSpreadOffset: 26,
      blushYOffset: 22,
      brows: true,
      mood,
    });
    ctx.fillStyle = '#341e36';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 22, 9, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx - 2.5, cy + 20, 2.5, 1.6, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (species === 'star') {
    // Glowing golden halo crown of crisp vector 4-point sparkles cleanly ABOVE the head!
    const haloY = cy - ry - 26;
    const haloPoints: readonly [number, number, number][] = [
      [-86, 18, 17],
      [-46, -12, 22],
      [0, -24, 28],
      [46, -12, 22],
      [86, 18, 17],
    ];
    for (const [dx, dy, r] of haloPoints) {
      drawFourPointSparkle(
        ctx,
        cx + dx,
        haloY + dy,
        r,
        r * 0.34,
        '#ffe46b',
        'rgba(196,128,24,0.45)',
        2.5,
      );
      drawFourPointSparkle(ctx, cx + dx, haloY + dy, r * 0.48, r * 0.16, '#fffef2');
    }

    drawFace(ctx, cx, cy, {
      eyeSpread: 42,
      eyeY: -2,
      eyeW: 12,
      eyeH: 15,
      mouthY: cy + 32,
      mouthStyle: 'smile',
      blush: true,
      blushSpreadOffset: 24,
      blushYOffset: 22,
      mood,
    });

    // Crisp vector cheek sparkles cleanly wide beside the blush cheeks
    for (const side of [-1, 1]) {
      drawFourPointSparkle(
        ctx,
        cx + side * 116,
        cy + 26,
        22,
        7.5,
        '#ffd954',
        'rgba(196,128,24,0.45)',
        2.5,
      );
      drawFourPointSparkle(ctx, cx + side * 116, cy + 26, 10, 3.2, '#fffef0');
    }
    return;
  }

  // blob / bunny default
  drawFace(ctx, cx, cy, {
    eyeSpread: 42,
    eyeY: -2,
    eyeW: 12,
    eyeH: 15,
    mouthY: cy + 30,
    mouthStyle: 'smile',
    blush: true,
    blushSpreadOffset: 24,
    blushYOffset: 22,
    mood,
  });
}

// ── 3D Plush Body UV Wrap Texture (`512 x 256`, `u=0.5` is front `+Z`) ─────

function drawWrappedMotif(
  w: number,
  x: number,
  y: number,
  drawFn: (px: number, py: number) => void,
): void {
  drawFn(x, y);
  if (x < 64) drawFn(x + w, y);
  if (x > w - 64) drawFn(x - w, y);
}

function drawBodyWrapTexture(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  species: Species,
  color: ColorId,
  pattern: PatternId,
  mood: SquishyMood,
): void {
  const palette = getPalette(color);
  const isRainbow = color === 'rainbow';

  // Base plush dye fill
  if (isRainbow) {
    ctx.fillStyle = makeSeamlessRainbow(ctx, w, h);
    ctx.fillRect(0, 0, w, h);
    // Soft creamy vertical lighting gradient so top reads bright and bottom grounds naturally
    const vg = ctx.createLinearGradient(0, 0, 0, h);
    vg.addColorStop(0, 'rgba(255,255,255,0.22)');
    vg.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    vg.addColorStop(1, 'rgba(80,35,90,0.16)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  } else {
    const vg = ctx.createLinearGradient(0, 0, 0, h);
    vg.addColorStop(0.0, palette.light);
    vg.addColorStop(0.32, palette.base);
    vg.addColorStop(0.76, palette.base);
    vg.addColorStop(1.0, palette.shade);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  }

  // Soft plush tummy patch (subtle warmth on belly for non-rainbow animals)
  const cx = w * 0.5;
  const faceY = h * 0.44;
  if (!isRainbow && (species === 'bear' || species === 'bunny' || species === 'cat')) {
    const tg = ctx.createRadialGradient(cx, h * 0.72, 6, cx, h * 0.72, 74);
    tg.addColorStop(0, 'rgba(255,250,242,0.48)');
    tg.addColorStop(1, 'rgba(255,250,242,0)');
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.ellipse(cx, h * 0.72, 68, 48, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wrapping pattern across tummy, sides, and back (keeping eye zone ultra-clean!)
  const inFaceZone = (px: number, py: number) =>
    Math.abs(px - cx) < 62 && py > faceY - 26 && py < faceY + 46;

  if (pattern === 'spots') {
    const dotCol = isRainbow ? 'rgba(255,255,255,0.64)' : palette.pattern;
    ctx.fillStyle = dotCol;
    const spots: readonly [number, number, number][] = [
      // Row 1 (upper sides/back)
      [42, 66, 16], [128, 58, 14], [386, 62, 15], [470, 70, 16],
      // Row 2 (mid sides/back)
      [12, 118, 18], [94, 126, 17], [176, 112, 14], [336, 114, 14], [418, 126, 17], [500, 118, 18],
      // Row 3 (lower tummy/sides/back)
      [54, 178, 18], [140, 184, 17], [220, 196, 15], [298, 196, 15], [374, 182, 17], [460, 178, 18],
      // Back center accents
      [0, 152, 15], [256, 36, 12],
    ];
    for (const [sx, sy, sr] of spots) {
      drawWrappedMotif(w, sx, sy, (px, py) => {
        if (inFaceZone(px, py)) return;
        ctx.beginPath();
        ctx.arc(px, py, sr, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  } else if (pattern === 'stripes') {
    ctx.fillStyle = isRainbow ? 'rgba(255,255,255,0.34)' : palette.pattern;
    for (const [sy, sh] of [
      [56, 18],
      [164, 20],
      [204, 16],
    ] as const) {
      ctx.fillRect(0, sy, w, sh);
    }
  } else if (pattern === 'hearts') {
    const heartCol = isRainbow ? 'rgba(255,255,255,0.72)' : 'rgba(255,238,246,0.78)';
    const hearts: readonly [number, number, number, number][] = [
      [34, 92, 26, -0.18], [116, 108, 28, 0.16], [174, 164, 24, -0.12],
      [342, 164, 24, 0.14], [398, 108, 28, -0.16], [478, 92, 26, 0.18],
      [68, 174, 24, 0.1], [256, 198, 22, 0], [444, 174, 24, -0.1],
      [24, 150, 20, -0.15], [492, 150, 20, 0.15],
    ];
    for (const [hx, hy, hs, rot] of hearts) {
      drawWrappedMotif(w, hx, hy, (px, py) => {
        if (inFaceZone(px, py)) return;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(rot);
        traceHeart(ctx, 0, 0, hs);
        ctx.fillStyle = heartCol;
        ctx.fill();
        ctx.restore();
      });
    }
  } else if (pattern === 'swirls') {
    const swirlCol = isRainbow ? 'rgba(255,255,255,0.68)' : palette.pattern;
    const swirls: readonly [number, number, number][] = [
      [42, 104, 20], [122, 118, 21], [176, 176, 17],
      [338, 176, 17], [394, 118, 21], [474, 104, 20],
      [78, 178, 18], [434, 178, 18], [256, 200, 16],
    ];
    for (const [sx, sy, sr] of swirls) {
      drawWrappedMotif(w, sx, sy, (px, py) => {
        if (inFaceZone(px, py)) return;
        drawSwirl(ctx, px, py, sr, swirlCol, 4.5);
      });
    }
  } else if (pattern === 'sparkle') {
    const stars: readonly [number, number, number][] = [
      [26, 78, 15], [108, 96, 18], [166, 152, 15], [348, 152, 15],
      [404, 96, 18], [486, 78, 15], [64, 170, 17], [256, 198, 16],
      [448, 170, 17], [18, 146, 12], [494, 146, 12], [256, 46, 13],
    ];
    for (const [sx, sy, sr] of stars) {
      drawWrappedMotif(w, sx, sy, (px, py) => {
        if (inFaceZone(px, py)) return;
        drawFourPointSparkle(ctx, px, py, sr, sr * 0.32, '#fff5b0', 'rgba(220,160,30,0.45)', 1.5);
      });
    }
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const [dx, dy, dr] of [
      [72, 68, 3.2], [148, 72, 2.8], [364, 72, 2.8], [440, 68, 3.2],
      [130, 182, 3], [382, 182, 3], [208, 188, 2.6], [304, 188, 2.6],
    ] as const) {
      ctx.beginPath();
      ctx.arc(dx, dy, dr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Species wrap details
  if (species === 'blob') {
    // Centered bao dumpling pleats radiating from the top knot pole
    ctx.strokeStyle = 'rgba(130,86,98,0.32)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    const pleats = 10;
    for (let i = 0; i < pleats; i++) {
      const px = (i + 0.5) * (w / pleats);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.quadraticCurveTo(px + (i % 2 === 0 ? 6 : -6), 24, px, 48);
      ctx.stroke();
    }
  } else if (species === 'cat') {
    // Forehead tabby stripes
    ctx.strokeStyle = 'rgba(120,76,92,0.32)';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    for (const dx of [-14, 0, 14]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx, faceY - 38);
      ctx.lineTo(cx + dx, faceY - 22 - (dx === 0 ? -4 : 0));
      ctx.stroke();
    }
  } else if (species === 'fox') {
    // Soft cream lower cheek/belly mask wrapping under the eyes
    ctx.fillStyle = 'rgba(255,250,242,0.9)';
    ctx.beginPath();
    ctx.moveTo(cx - 104, faceY + 26);
    ctx.quadraticCurveTo(cx - 48, faceY + 6, cx, faceY + 20);
    ctx.quadraticCurveTo(cx + 48, faceY + 6, cx + 104, faceY + 26);
    ctx.quadraticCurveTo(cx + 76, h * 0.92, cx, h * 0.92);
    ctx.quadraticCurveTo(cx - 76, h * 0.92, cx - 104, faceY + 26);
    ctx.closePath();
    ctx.fill();
  } else if (species === 'owl') {
    // Soft cream scalloped belly feathers around front lower tummy
    ctx.fillStyle = 'rgba(255,248,236,0.72)';
    ctx.beginPath();
    ctx.ellipse(cx, h * 0.72, 66, 46, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(128,88,68,0.28)';
    ctx.lineWidth = 3.2;
    for (const row of [0, 1]) {
      const count = row === 0 ? 3 : 2;
      for (let i = 0; i < count; i++) {
        const fx = cx + (i - (count - 1) / 2) * 32;
        const fy = h * 0.65 + row * 19;
        ctx.beginPath();
        ctx.arc(fx, fy, 11, 0.14 * Math.PI, 0.86 * Math.PI);
        ctx.stroke();
      }
    }
    // Warm cream eye discs
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#fff9ee';
      ctx.beginPath();
      ctx.ellipse(cx + side * 28, faceY, 27, 29, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,84,64,0.22)';
      ctx.lineWidth = 2.8;
      ctx.stroke();
    }
  }

  // Expressive front face mapped to UV center (u=0.5, x=256)
  if (species === 'bear') {
    // 3D raised muzzle, nose & smile live on the mesh; paint crisp eyes & rosy cheeks here
    drawFace(ctx, cx, faceY - 6, {
      eyeSpread: 28,
      eyeY: -2,
      eyeW: 8.5,
      eyeH: 10.5,
      mouthStyle: 'none',
      blush: true,
      blushSpreadOffset: 16,
      blushYOffset: 15,
      blushW: 13,
      blushH: 8.5,
      mood,
    });
  } else if (species === 'owl') {
    // Real 3D beak sits on the mesh; NO mouth peeking beneath it!
    drawFace(ctx, cx, faceY, {
      eyeSpread: 28,
      eyeY: 0,
      eyeW: 11.5,
      eyeH: 13,
      mouthStyle: 'none',
      blush: false,
      mood,
    });
  } else if (species === 'pig') {
    // Real 3D pink snout sits around faceY+18; paint eyes cleanly above & tiny smile BELOW!
    drawFace(ctx, cx, faceY - 8, {
      eyeSpread: 30,
      eyeY: -4,
      eyeW: 8.5,
      eyeH: 10.5,
      mouthY: faceY + 46,
      mouthScale: 0.78,
      mouthStyle: 'tiny',
      blush: true,
      blushSpreadOffset: 18,
      blushYOffset: 16,
      blushW: 12,
      blushH: 7.5,
      mood,
    });
  } else if (species === 'cat') {
    drawFace(ctx, cx, faceY, {
      eyeSpread: 28,
      eyeY: -2,
      eyeW: 9,
      eyeH: 11.5,
      mouthY: faceY + 20,
      mouthScale: 0.85,
      mouthStyle: 'cat',
      blush: true,
      blushSpreadOffset: 16,
      blushYOffset: 14,
      blushW: 12,
      blushH: 7.5,
      mood,
    });
  } else if (species === 'fox') {
    drawFace(ctx, cx, faceY, {
      eyeSpread: 28,
      eyeY: -2,
      eyeW: 8.5,
      eyeH: 11,
      mouthY: faceY + 26,
      mouthScale: 0.78,
      mouthStyle: 'cat',
      blush: true,
      blushSpreadOffset: 17,
      blushYOffset: 16,
      blushW: 12,
      blushH: 7.5,
      brows: true,
      mood,
    });
  } else if (species === 'star') {
    drawFace(ctx, cx, faceY, {
      eyeSpread: 28,
      eyeY: -2,
      eyeW: 9,
      eyeH: 11.5,
      mouthY: faceY + 22,
      mouthScale: 0.86,
      mouthStyle: 'smile',
      blush: true,
      blushSpreadOffset: 16,
      blushYOffset: 14,
      blushW: 12,
      blushH: 7.5,
      mood,
    });
    // Crisp vector cheek sparkles cleanly outside cheeks
    for (const side of [-1, 1]) {
      drawFourPointSparkle(ctx, cx + side * 66, faceY + 14, 13, 4.4, '#ffe260', 'rgba(190,130,20,0.45)', 1.5);
    }
  } else {
    // blob / bunny
    drawFace(ctx, cx, faceY, {
      eyeSpread: 28,
      eyeY: -2,
      eyeW: 9,
      eyeH: 11.5,
      mouthY: faceY + 22,
      mouthScale: 0.88,
      mouthStyle: 'smile',
      blush: true,
      blushSpreadOffset: 16,
      blushYOffset: 14,
      blushW: 13,
      blushH: 8,
      mood,
    });
  }
}

// ── Caches & Public Exports ────────────────────────────────────────────────

const speciesTexCache = new Map<Species, THREE.CanvasTexture>();
const speciesDataUrlCache = new Map<Species, string>();
const coloredDataUrlCache = new Map<string, string>();
const outlineTexCache = new Map<number, THREE.CanvasTexture>();
const bodyTexCache = new Map<string, THREE.CanvasTexture>();

let sharedHeartTex: THREE.CanvasTexture | null = null;
let sharedSparkleTex: THREE.CanvasTexture | null = null;

function markShared(tex: THREE.CanvasTexture): THREE.CanvasTexture {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  return tex;
}

export function ensureSpeciesArt(species: Species): THREE.CanvasTexture {
  const hit = speciesTexCache.get(species);
  if (hit) return hit;

  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  drawSpecies2D(ctx, species, size, 'cream', 'solid', 'normal');

  const tex = markShared(new THREE.CanvasTexture(c));
  tex.anisotropy = 4;
  speciesTexCache.set(species, tex);
  speciesDataUrlCache.set(species, c.toDataURL('image/png'));
  return tex;
}

export function getSpeciesArtDataUrl(species: Species): string {
  ensureSpeciesArt(species);
  return speciesDataUrlCache.get(species) ?? '';
}

function drawAccessory2D(
  ctx: CanvasRenderingContext2D,
  accessory: AccessoryId,
  size: number,
): void {
  if (accessory === 'none') return;
  const cx = size * 0.5;
  const cy = size * 0.57;
  const rx = size * 0.33;
  const ry = size * 0.295;
  const topY = cy - ry;

  ctx.save();
  if (accessory === 'sprout') {
    ctx.strokeStyle = '#48a84e';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, topY + 6);
    ctx.quadraticCurveTo(cx + 4, topY - 28, cx, topY - 46);
    ctx.stroke();

    ctx.fillStyle = '#6fe06e';
    ctx.strokeStyle = '#367e3e';
    ctx.lineWidth = 4;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(cx + side * 24, topY - 42);
      ctx.rotate(side * 0.45);
      ctx.beginPath();
      ctx.ellipse(0, 0, 22, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else if (accessory === 'bow') {
    const bx = cx + 44;
    const by = topY + 12;
    ctx.translate(bx, by);
    ctx.rotate(0.28);
    ctx.fillStyle = '#ff6eb4';
    ctx.strokeStyle = '#9c2c66';
    ctx.lineWidth = 4.5;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * 24, 0, 22, 15, side * -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#ff98cc';
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (accessory === 'glasses') {
    const gy = cy - 4;
    ctx.strokeStyle = '#3a2248';
    ctx.lineWidth = 6;
    ctx.fillStyle = 'rgba(255, 220, 100, 0.42)';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + side * 44, gy, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - 20, gy);
    ctx.lineTo(cx + 20, gy);
    ctx.stroke();
  } else if (accessory === 'flower') {
    const cols = ['#ff8ec8', '#ffe866', '#92f0d0', '#84d0ff', '#d0a8ff'];
    for (let i = 0; i < 5; i++) {
      const fx = cx + (i - 2) * 32;
      const fy = topY + 14 + Math.abs(i - 2) * 6;
      ctx.fillStyle = cols[i]!;
      ctx.strokeStyle = 'rgba(90,40,80,0.35)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(fx, fy, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff394';
      ctx.beginPath();
      ctx.arc(fx, fy, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (accessory === 'scarf') {
    const sy = cy + ry * 0.62;
    ctx.fillStyle = '#ff6d8c';
    ctx.strokeStyle = '#9e2a4a';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.ellipse(cx, sy, rx * 0.88, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Tail hanging down right
    ctx.beginPath();
    ctx.roundRect(cx + 36, sy - 4, 28, 56, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffe87a';
    ctx.fillRect(cx + 39, sy + 28, 22, 9);
  } else if (accessory === 'wizard') {
    const wy = topY + 8;
    ctx.fillStyle = '#6c4ce0';
    ctx.strokeStyle = '#361f7a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(cx, wy, 76, 18, -0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 46, wy - 4);
    ctx.quadraticCurveTo(cx - 10, wy - 115, cx + 18, wy - 108);
    ctx.quadraticCurveTo(cx + 28, wy - 56, cx + 46, wy - 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    drawFourPointSparkle(ctx, cx - 2, wy - 42, 16, 6, '#ffe46b');
  }
  ctx.restore();
}

export function getColoredSquishyDataUrl(
  species: Species,
  color: ColorId,
  pattern: PatternId = 'solid',
  accessory: AccessoryId = 'none',
): string {
  const key = `${species}|${color}|${pattern}|${accessory}`;
  const hit = coloredDataUrlCache.get(key);
  if (hit) return hit;

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.scale(0.5, 0.5);
  drawSpecies2D(ctx, species, 512, color, pattern, 'normal');
  if (accessory && accessory !== 'none') {
    drawAccessory2D(ctx, accessory, 512);
  }
  ctx.restore();

  const url = c.toDataURL('image/png');
  coloredDataUrlCache.set(key, url);
  return url;
}

export function preloadAllSpeciesArt(list: readonly Species[]): void {
  for (const s of list) ensureSpeciesArt(s);
}

/** Cached soft circular radial glow texture for ground/halo accents. */
export function makeOutlineTexture(color: number): THREE.CanvasTexture {
  const hit = outlineTexCache.get(color);
  if (hit) return hit;

  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 18, 64, 64, 60);
  const col = '#' + color.toString(16).padStart(6, '0');
  g.addColorStop(0, col + 'bb');
  g.addColorStop(0.5, col + '44');
  g.addColorStop(1, col + '00');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);

  const tex = markShared(new THREE.CanvasTexture(c));
  outlineTexCache.set(color, tex);
  return tex;
}

/** Crisp vector-drawn pink glossy heart texture (zero OS emoji variance!). */
export function getSharedHeartTexture(): THREE.CanvasTexture {
  if (sharedHeartTex) return sharedHeartTex;

  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(50, 44, 6, 64, 66, 56);
  grad.addColorStop(0, '#ffb8d4');
  grad.addColorStop(0.5, '#ff5c96');
  grad.addColorStop(1, '#e63676');

  traceHeart(ctx, 64, 66, 86);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(130,24,62,0.45)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Glossy specular highlight on top-left lobe
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(45, 48, 11, 6.5, -0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(58, 56, 3.2, 0, Math.PI * 2);
  ctx.fill();

  sharedHeartTex = markShared(new THREE.CanvasTexture(c));
  return sharedHeartTex;
}

/** Crisp vector-drawn golden 4-point sparkle texture (zero OS emoji variance!). */
export function getSharedSparkleTexture(): THREE.CanvasTexture {
  if (sharedSparkleTex) return sharedSparkleTex;

  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Soft warm glow behind sparkle
  const halo = ctx.createRadialGradient(64, 64, 4, 64, 64, 58);
  halo.addColorStop(0, 'rgba(255,244,160,0.85)');
  halo.addColorStop(0.45, 'rgba(255,212,92,0.28)');
  halo.addColorStop(1, 'rgba(255,212,92,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  // Crisp outer golden 4-point star
  drawFourPointSparkle(ctx, 64, 64, 50, 15, '#ffe066', 'rgba(210,140,20,0.45)', 3);
  // Pure white glowing core
  drawFourPointSparkle(ctx, 64, 64, 28, 8, '#fffef4');

  sharedSparkleTex = markShared(new THREE.CanvasTexture(c));
  return sharedSparkleTex;
}

/** Cached UV-wrapped plush body texture for the 3D mochi mesh. */
export function makeBodyTexture(
  species: Species,
  color: ColorId,
  pattern: PatternId,
  mood: SquishyMood = 'normal',
): THREE.CanvasTexture {
  const key = `${species}|${color}|${pattern}|${mood}`;
  const hit = bodyTexCache.get(key);
  if (hit) return hit;

  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  drawBodyWrapTexture(ctx, w, h, species, color, pattern, mood);

  const tex = markShared(new THREE.CanvasTexture(c));
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  bodyTexCache.set(key, tex);
  return tex;
}
