import * as THREE from 'three';
import type { Species } from '../data/types';

/**
 * Unique hand-drawn-style dumpling art per species (canvas).
 * Cream-forward so SpriteMaterial color tint reads as plush dye.
 */

type Pt = { x: number; y: number };

function roundBody(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): void {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.closePath();
}

function softShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): void {
  const g = ctx.createRadialGradient(cx, cy + 8, 10, cx, cy + 8, rx * 1.15);
  g.addColorStop(0, 'rgba(40,20,50,0.18)');
  g.addColorStop(1, 'rgba(40,20,50,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, cy + ry * 0.55, rx * 1.05, ry * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
}

function dumplingFill(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): void {
  // base cream body
  const body = ctx.createRadialGradient(cx - rx * 0.25, cy - ry * 0.35, 8, cx, cy, rx);
  body.addColorStop(0, '#fffdf8');
  body.addColorStop(0.55, '#fff4e4');
  body.addColorStop(1, '#f0d8c0');
  roundBody(ctx, cx, cy, rx, ry);
  ctx.fillStyle = body;
  ctx.fill();

  // seam pleats (bao top)
  ctx.strokeStyle = 'rgba(180,140,120,0.35)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI * 0.75 + (i / 5) * Math.PI * 0.9;
    const x0 = cx + Math.cos(a) * rx * 0.15;
    const y0 = cy - ry * 0.55;
    const x1 = cx + Math.cos(a) * rx * 0.72;
    const y1 = cy - ry * 0.05 + Math.sin(a) * 8;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx + Math.cos(a) * rx * 0.4, cy - ry * 0.45, x1, y1);
    ctx.stroke();
  }

  // soft highlight
  const hi = ctx.createRadialGradient(cx - rx * 0.3, cy - ry * 0.4, 4, cx - rx * 0.2, cy - ry * 0.25, rx * 0.55);
  hi.addColorStop(0, 'rgba(255,255,255,0.75)');
  hi.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hi;
  roundBody(ctx, cx - rx * 0.12, cy - ry * 0.15, rx * 0.7, ry * 0.55);
  ctx.fill();

  // outline
  ctx.strokeStyle = 'rgba(90,50,70,0.22)';
  ctx.lineWidth = 6;
  roundBody(ctx, cx, cy, rx, ry);
  ctx.stroke();
}

function face(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  opts: {
    eyeSpread?: number;
    eyeY?: number;
    eyeW?: number;
    eyeH?: number;
    mouth?: 'smile' | 'cat' | 'o' | 'tiny';
    blush?: boolean;
    brows?: boolean;
  } = {},
): void {
  const spread = opts.eyeSpread ?? 34;
  const eyeY = cy + (opts.eyeY ?? 8);
  const ew = opts.eyeW ?? 11;
  const eh = opts.eyeH ?? 14;

  // blush
  if (opts.blush !== false) {
    ctx.fillStyle = 'rgba(255,130,160,0.38)';
    ctx.beginPath();
    ctx.ellipse(cx - spread - 18, eyeY + 16, 16, 10, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + spread + 18, eyeY + 16, 16, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // eyes
  const drawEye = (ex: number) => {
    ctx.fillStyle = '#2a1830';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, ew, eh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(ex - 3, eyeY - 4, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + 2, eyeY + 3, 1.8, 0, Math.PI * 2);
    ctx.fill();
  };
  drawEye(cx - spread);
  drawEye(cx + spread);

  if (opts.brows) {
    ctx.strokeStyle = 'rgba(60,30,50,0.45)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - spread - 10, eyeY - eh - 8);
    ctx.quadraticCurveTo(cx - spread, eyeY - eh - 14, cx - spread + 10, eyeY - eh - 6);
    ctx.moveTo(cx + spread - 10, eyeY - eh - 6);
    ctx.quadraticCurveTo(cx + spread, eyeY - eh - 14, cx + spread + 10, eyeY - eh - 8);
    ctx.stroke();
  }

  // mouth
  ctx.strokeStyle = '#2a1830';
  ctx.fillStyle = '#2a1830';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  const mouth = opts.mouth ?? 'smile';
  if (mouth === 'smile') {
    ctx.beginPath();
    ctx.arc(cx, eyeY + 22, 16, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  } else if (mouth === 'cat') {
    ctx.beginPath();
    ctx.moveTo(cx - 10, eyeY + 24);
    ctx.quadraticCurveTo(cx - 4, eyeY + 30, cx, eyeY + 24);
    ctx.quadraticCurveTo(cx + 4, eyeY + 30, cx + 10, eyeY + 24);
    ctx.stroke();
  } else if (mouth === 'o') {
    ctx.beginPath();
    ctx.ellipse(cx, eyeY + 26, 7, 8, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(cx, eyeY + 24, 6, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
  }
}

function earPair(
  ctx: CanvasRenderingContext2D,
  left: Pt[],
  right: Pt[],
  fill = '#fff4e4',
  stroke = 'rgba(90,50,70,0.25)',
  inner?: string,
): void {
  const draw = (pts: Pt[], inn?: string) => {
    ctx.beginPath();
    ctx.moveTo(pts[0]!.x, pts[0]!.y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 5;
    ctx.stroke();
    if (inn && pts.length >= 3) {
      ctx.beginPath();
      const mid = pts[1]!;
      ctx.ellipse(mid.x * 0.7 + pts[0]!.x * 0.3, mid.y * 0.7 + pts[0]!.y * 0.3, 10, 16, 0, 0, Math.PI * 2);
      ctx.fillStyle = inn;
      ctx.fill();
    }
  };
  draw(left, inner);
  draw(right, inner);
}

function drawSpecies(ctx: CanvasRenderingContext2D, species: Species, size: number): void {
  const cx = size / 2;
  const cy = size / 2 + 18;
  const rx = size * 0.32;
  const ry = size * 0.3;

  softShadow(ctx, cx, cy, rx, ry);

  // species extras BEHIND body
  if (species === 'bunny') {
    earPair(
      ctx,
      [
        { x: cx - 48, y: cy - 40 },
        { x: cx - 70, y: cy - 150 },
        { x: cx - 20, y: cy - 50 },
      ],
      [
        { x: cx + 48, y: cy - 40 },
        { x: cx + 70, y: cy - 150 },
        { x: cx + 20, y: cy - 50 },
      ],
      '#fff6ec',
      'rgba(90,50,70,0.22)',
      'rgba(255,170,190,0.55)',
    );
  }

  if (species === 'cat') {
    // triangle ears
    ctx.fillStyle = '#fff4e4';
    ctx.strokeStyle = 'rgba(90,50,70,0.22)';
    ctx.lineWidth = 5;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + side * 40, cy - 50);
      ctx.lineTo(cx + side * 72, cy - 120);
      ctx.lineTo(cx + side * 10, cy - 55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,160,190,0.5)';
      ctx.beginPath();
      ctx.moveTo(cx + side * 42, cy - 58);
      ctx.lineTo(cx + side * 62, cy - 105);
      ctx.lineTo(cx + side * 22, cy - 60);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff4e4';
    }
  }

  if (species === 'fox') {
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#fff0e0';
      ctx.beginPath();
      ctx.moveTo(cx + side * 36, cy - 40);
      ctx.lineTo(cx + side * 90, cy - 100);
      ctx.lineTo(cx + side * 8, cy - 48);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,50,70,0.2)';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,140,100,0.45)';
      ctx.beginPath();
      ctx.moveTo(cx + side * 40, cy - 48);
      ctx.lineTo(cx + side * 78, cy - 92);
      ctx.lineTo(cx + side * 18, cy - 52);
      ctx.closePath();
      ctx.fill();
    }
  }

  if (species === 'owl') {
    // ear tufts
    for (const side of [-1, 1]) {
      ctx.strokeStyle = 'rgba(120,90,70,0.35)';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx + side * 50, cy - 70);
      ctx.lineTo(cx + side * 68, cy - 120);
      ctx.stroke();
    }
  }

  if (species === 'bear') {
    // round ears behind
    for (const side of [-1, 1]) {
      const ex = cx + side * 78;
      const ey = cy - 70;
      const eg = ctx.createRadialGradient(ex - 6, ey - 6, 4, ex, ey, 28);
      eg.addColorStop(0, '#fff8f0');
      eg.addColorStop(1, '#f0d8c0');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(ex, ey, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,50,70,0.2)';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,190,160,0.45)';
      ctx.beginPath();
      ctx.arc(ex, ey, 12, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (species === 'pig') {
    // tiny ears
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#ffe8f0';
      ctx.beginPath();
      ctx.ellipse(cx + side * 70, cy - 50, 18, 22, side * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,50,70,0.2)';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  }

  if (species === 'star') {
    // sparkle halo
    ctx.save();
    ctx.translate(cx, cy - ry - 10);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const r = 70;
      ctx.fillStyle = 'rgba(255,220,100,0.85)';
      ctx.beginPath();
      const sx = Math.cos(a) * r;
      const sy = Math.sin(a) * r * 0.55;
      // 4-point sparkle
      ctx.moveTo(sx, sy - 14);
      ctx.lineTo(sx + 4, sy);
      ctx.lineTo(sx, sy + 14);
      ctx.lineTo(sx - 4, sy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  dumplingFill(ctx, cx, cy, rx, ry);

  // species extras IN FRONT
  if (species === 'pig') {
    // snout
    ctx.fillStyle = '#ffc0d0';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 28, 32, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,50,70,0.2)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = 'rgba(90,40,60,0.35)';
    ctx.beginPath();
    ctx.ellipse(cx - 10, cy + 28, 6, 8, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 10, cy + 28, 6, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    face(ctx, cx, cy - 10, { eyeSpread: 38, eyeY: -6, eyeH: 12, mouth: 'tiny', blush: false });
    return;
  }

  if (species === 'fox') {
    // white muzzle patch
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 30, 40, 32, 0, 0, Math.PI * 2);
    ctx.fill();
    face(ctx, cx, cy, { eyeSpread: 32, eyeH: 13, mouth: 'tiny', brows: true });
    // nose
    ctx.fillStyle = '#2a1830';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 22, 6, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (species === 'owl') {
    // big eye discs
    for (const side of [-1, 1]) {
      ctx.fillStyle = 'rgba(255,248,230,0.95)';
      ctx.beginPath();
      ctx.ellipse(cx + side * 36, cy + 4, 34, 36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,90,50,0.25)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    face(ctx, cx, cy, { eyeSpread: 36, eyeW: 14, eyeH: 16, mouth: 'o', blush: false });
    // beak
    ctx.fillStyle = '#f0b060';
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy + 18);
    ctx.lineTo(cx, cy + 36);
    ctx.lineTo(cx + 8, cy + 18);
    ctx.closePath();
    ctx.fill();
    return;
  }

  if (species === 'cat') {
    face(ctx, cx, cy, { eyeSpread: 34, eyeH: 15, mouth: 'cat', blush: true });
    // whiskers
    ctx.strokeStyle = 'rgba(60,30,50,0.35)';
    ctx.lineWidth = 2.5;
    for (const side of [-1, 1]) {
      for (const dy of [-6, 2, 10]) {
        ctx.beginPath();
        ctx.moveTo(cx + side * 20, cy + 18 + dy * 0.3);
        ctx.lineTo(cx + side * 70, cy + 14 + dy);
        ctx.stroke();
      }
    }
    return;
  }

  if (species === 'bear') {
    face(ctx, cx, cy, { eyeSpread: 36, eyeW: 10, eyeH: 12, mouth: 'smile', blush: true });
    // muzzle
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 30, 28, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a1830';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 22, 7, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (species === 'star') {
    face(ctx, cx, cy, { eyeSpread: 32, mouth: 'smile', blush: true });
    // cheek stars
    ctx.fillStyle = 'rgba(255,200,80,0.9)';
    ctx.font = '28px serif';
    ctx.textAlign = 'center';
    ctx.fillText('✦', cx - 70, cy + 30);
    ctx.fillText('✦', cx + 70, cy + 30);
    return;
  }

  // blob default — classic bao face
  face(ctx, cx, cy, { mouth: 'smile', blush: true });
}

const textureCache = new Map<Species, THREE.CanvasTexture>();
const dataUrlCache = new Map<Species, string>();

export function ensureSpeciesArt(species: Species): THREE.CanvasTexture {
  const hit = textureCache.get(species);
  if (hit) return hit;

  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  drawSpecies(ctx, species, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.userData.shared = true;
  textureCache.set(species, tex);
  dataUrlCache.set(species, c.toDataURL('image/png'));
  return tex;
}

export function getSpeciesArtDataUrl(species: Species): string {
  ensureSpeciesArt(species);
  return dataUrlCache.get(species) ?? '';
}

export function preloadAllSpeciesArt(speciesList: Species[]): void {
  for (const s of speciesList) ensureSpeciesArt(s);
}

/** Soft circular outline / rim glow behind body */
export function makeOutlineTexture(hex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 40, 128, 128, 120);
  const col = '#' + hex.toString(16).padStart(6, '0');
  g.addColorStop(0, col + 'aa');
  g.addColorStop(0.45, col + '44');
  g.addColorStop(1, col + '00');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
