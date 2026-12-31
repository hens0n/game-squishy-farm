import * as THREE from 'three';
import { cloneMap, getEnvTexture } from './assets';

/** Shared farm textures — prefers loaded art, falls back to procedural canvas. */

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')!];
}

function toTexture(c: HTMLCanvasElement, repeat = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 8;
  return tex;
}

export function makeSkyTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(512);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#4aa8e8');
  g.addColorStop(0.4, '#8ecff5');
  g.addColorStop(0.68, '#c8e8ff');
  g.addColorStop(0.85, '#ffe8c0');
  g.addColorStop(1, '#ffd0a0');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  const sun = ctx.createRadialGradient(390, 100, 8, 390, 100, 160);
  sun.addColorStop(0, 'rgba(255,252,230,1)');
  sun.addColorStop(0.25, 'rgba(255,236,170,0.55)');
  sun.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, 512, 512);

  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  drawCloud(ctx, 80, 180, 1.1);
  drawCloud(ctx, 220, 140, 0.85);
  drawCloud(ctx, 360, 200, 1.0);
  drawCloud(ctx, 140, 260, 0.7);
  ctx.fillStyle = 'rgba(255,255,255,0.38)';
  drawCloud(ctx, 300, 280, 0.9);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

function drawCloud(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  const blobs = [
    [0, 0, 36],
    [28, 4, 30],
    [-26, 6, 28],
    [12, -14, 24],
    [-10, -10, 22],
  ] as const;
  for (const [dx, dy, r] of blobs) {
    ctx.beginPath();
    ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

let _grass: THREE.Texture | null = null;
let _path: THREE.Texture | null = null;
let _wood: THREE.Texture | null = null;
let _leaves: THREE.Texture | null = null;
let _glow: THREE.CanvasTexture | null = null;
let _smoke: THREE.CanvasTexture | null = null;
let _pathAlpha: THREE.CanvasTexture | null = null;
let _discAlpha: THREE.CanvasTexture | null = null;
let _petal: THREE.CanvasTexture | null = null;
const _stucco = new Map<string, THREE.CanvasTexture>();

export function makeGrassTexture(): THREE.Texture {
  if (_grass) return _grass;
  const art = getEnvTexture('grass');
  if (art) {
    _grass = art;
    return _grass;
  }
  const [c, ctx] = canvas(256);
  ctx.fillStyle = '#5fba52';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const shade = 80 + Math.random() * 80;
    const a = 0.08 + Math.random() * 0.18;
    ctx.fillStyle = `rgba(${shade * 0.45},${shade},${shade * 0.35},${a})`;
    ctx.fillRect(x, y, 2 + Math.random() * 4, 2 + Math.random() * 4);
  }

  for (let i = 0; i < 500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.strokeStyle = `rgba(40,120,40,${0.12 + Math.random() * 0.2})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 4, y - 4 - Math.random() * 6);
    ctx.stroke();
  }

  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = 'rgba(255,255,200,0.15)';
    ctx.beginPath();
    ctx.arc(Math.random() * 256, Math.random() * 256, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  _grass = toTexture(c, 14);
  _grass.userData.shared = true;
  return _grass;
}

/** Per-surface clone of grass texture with custom tiling repeat (caller owns disposal). */
export function makeGrassTextureWithRepeat(rx: number, ry = rx): THREE.Texture {
  const base = makeGrassTexture();
  return cloneMap(base, rx, ry) ?? base;
}

export function makePathTexture(): THREE.Texture {
  if (_path) return _path;
  const art = getEnvTexture('path');
  if (art) {
    _path = art;
    return _path;
  }
  const [c, ctx] = canvas(128);
  ctx.fillStyle = '#e2c896';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 400; i++) {
    const g = 160 + Math.random() * 60;
    ctx.fillStyle = `rgba(${g},${g - 30},${g - 70},${0.15 + Math.random() * 0.25})`;
    ctx.beginPath();
    ctx.ellipse(
      Math.random() * 128,
      Math.random() * 128,
      2 + Math.random() * 6,
      1 + Math.random() * 3,
      Math.random() * Math.PI,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  _path = toTexture(c, 4);
  _path.userData.shared = true;
  return _path;
}

/** Per-surface clone of path texture scaled to segment length (caller owns disposal). */
export function makePathTextureWithRepeat(rx: number, ry = rx): THREE.Texture {
  const base = makePathTexture();
  return cloneMap(base, rx, ry) ?? base;
}

export function makeWoodTexture(): THREE.Texture {
  if (_wood) return _wood;
  const art = getEnvTexture('wood');
  if (art) {
    _wood = art;
    return _wood;
  }
  const [c, ctx] = canvas(128);
  const g = ctx.createLinearGradient(0, 0, 128, 0);
  g.addColorStop(0, '#c48a52');
  g.addColorStop(0.5, '#e0b078');
  g.addColorStop(1, '#b87840');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 18; i++) {
    ctx.strokeStyle = `rgba(90,50,20,${0.08 + Math.random() * 0.12})`;
    ctx.lineWidth = 1 + Math.random() * 2;
    const y = (i / 18) * 128 + Math.random() * 4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(40, y + 3, 80, y - 3, 128, y + 1);
    ctx.stroke();
  }
  _wood = toTexture(c, 2);
  _wood.userData.shared = true;
  return _wood;
}

export function makeLeavesTexture(): THREE.Texture {
  if (_leaves) return _leaves;
  const art = getEnvTexture('leaves');
  if (art) {
    _leaves = art;
    return _leaves;
  }
  const [c, ctx] = canvas(128);
  ctx.fillStyle = '#3f9e4a';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 80; i++) {
    ctx.fillStyle = `rgba(${40 + Math.random() * 80},${120 + Math.random() * 80},${40 + Math.random() * 40},0.35)`;
    ctx.beginPath();
    ctx.arc(Math.random() * 128, Math.random() * 128, 8 + Math.random() * 16, 0, Math.PI * 2);
    ctx.fill();
  }
  _leaves = toTexture(c, 1);
  _leaves.userData.shared = true;
  return _leaves;
}

export function makeStuccoTexture(hex: string): THREE.CanvasTexture {
  const cached = _stucco.get(hex);
  if (cached) return cached;
  const [c, ctx] = canvas(128);
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 600; i++) {
    const v = Math.random() * 40 - 20;
    ctx.fillStyle = `rgba(${128 + v},${128 + v},${128 + v},${0.04 + Math.random() * 0.06})`;
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  const tex = toTexture(c, 3);
  tex.userData.shared = true;
  _stucco.set(hex, tex);
  return tex;
}

/** Soft radial glow for additive lantern/campfire/sun halo sprites. */
export function makeGlowSpriteTexture(): THREE.CanvasTexture {
  if (_glow) return _glow;
  const [c, ctx] = canvas(128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(255, 248, 215, 1.0)');
  g.addColorStop(0.22, 'rgba(255, 220, 150, 0.72)');
  g.addColorStop(0.55, 'rgba(255, 185, 100, 0.22)');
  g.addColorStop(1, 'rgba(255, 160, 80, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  _glow = new THREE.CanvasTexture(c);
  _glow.colorSpace = THREE.SRGBColorSpace;
  _glow.userData.shared = true;
  return _glow;
}

/** Soft fluffy puff texture for chimney smoke particles. */
export function makeSmokeTexture(): THREE.CanvasTexture {
  if (_smoke) return _smoke;
  const [c, ctx] = canvas(64);
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(255, 250, 246, 0.85)');
  g.addColorStop(0.55, 'rgba(244, 238, 236, 0.42)');
  g.addColorStop(1, 'rgba(240, 234, 236, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  _smoke = new THREE.CanvasTexture(c);
  _smoke.colorSpace = THREE.SRGBColorSpace;
  _smoke.userData.shared = true;
  return _smoke;
}

/** Soft feathered alpha mask for rectangular paths (rounded ends + soft edges). */
export function makePathAlphaMask(): THREE.CanvasTexture {
  if (_pathAlpha) return _pathAlpha;
  const [c, ctx] = canvas(128);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 128, 128);
  // Horizontal edge feather
  const gx = ctx.createLinearGradient(0, 0, 128, 0);
  gx.addColorStop(0, 'rgba(255,255,255,0)');
  gx.addColorStop(0.16, 'rgba(255,255,255,1)');
  gx.addColorStop(0.84, 'rgba(255,255,255,1)');
  gx.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gx;
  ctx.fillRect(0, 0, 128, 128);
  // Vertical end feather
  ctx.globalCompositeOperation = 'destination-in';
  const gy = ctx.createLinearGradient(0, 0, 0, 128);
  gy.addColorStop(0, 'rgba(255,255,255,0)');
  gy.addColorStop(0.12, 'rgba(255,255,255,1)');
  gy.addColorStop(0.88, 'rgba(255,255,255,1)');
  gy.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gy;
  ctx.fillRect(0, 0, 128, 128);
  ctx.globalCompositeOperation = 'source-over';
  _pathAlpha = new THREE.CanvasTexture(c);
  _pathAlpha.userData.shared = true;
  return _pathAlpha;
}

/** Soft radial feather alpha mask for grass/meadow discs. */
export function makeSoftDiscAlphaMask(): THREE.CanvasTexture {
  if (_discAlpha) return _discAlpha;
  const [c, ctx] = canvas(128);
  const g = ctx.createRadialGradient(64, 64, 24, 64, 64, 63);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.72, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.92, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  _discAlpha = new THREE.CanvasTexture(c);
  _discAlpha.userData.shared = true;
  return _discAlpha;
}

/** Soft sakura petal texture for blossom breeze weather. */
export function makePetalTexture(): THREE.CanvasTexture {
  if (_petal) return _petal;
  const [c, ctx] = canvas(64);
  ctx.clearRect(0, 0, 64, 64);
  const g = ctx.createRadialGradient(28, 26, 4, 32, 32, 26);
  g.addColorStop(0, '#fff5f9');
  g.addColorStop(0.55, '#ffb4d4');
  g.addColorStop(1, '#ff7eb3');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(32, 10);
  ctx.bezierCurveTo(50, 16, 54, 42, 32, 54);
  ctx.bezierCurveTo(10, 42, 14, 16, 32, 10);
  ctx.closePath();
  ctx.fill();
  _petal = new THREE.CanvasTexture(c);
  _petal.colorSpace = THREE.SRGBColorSpace;
  _petal.userData.shared = true;
  return _petal;
}

export function disposeProceduralTextures(): void {
  const disposeIfOwned = (t: THREE.Texture | null) => {
    if (t && t !== getEnvTexture('grass') && t !== getEnvTexture('path') && t !== getEnvTexture('wood') && t !== getEnvTexture('leaves')) {
      t.dispose();
    }
  };
  disposeIfOwned(_grass);
  disposeIfOwned(_path);
  disposeIfOwned(_wood);
  disposeIfOwned(_leaves);
  _glow?.dispose();
  _smoke?.dispose();
  _pathAlpha?.dispose();
  _discAlpha?.dispose();
  _petal?.dispose();
  for (const t of _stucco.values()) t.dispose();
  _grass = null;
  _path = null;
  _wood = null;
  _leaves = null;
  _glow = null;
  _smoke = null;
  _pathAlpha = null;
  _discAlpha = null;
  _petal = null;
  _stucco.clear();
}
