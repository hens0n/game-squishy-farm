import * as THREE from 'three';

/** Shared procedural canvas textures for the farm (no external deps). */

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
  g.addColorStop(0, '#5eb0e8');
  g.addColorStop(0.45, '#9ad4f5');
  g.addColorStop(0.72, '#c8e8ff');
  g.addColorStop(0.88, '#ffe8c8');
  g.addColorStop(1, '#ffd4a8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  // soft sun glow
  const sun = ctx.createRadialGradient(380, 120, 10, 380, 120, 140);
  sun.addColorStop(0, 'rgba(255,250,220,0.95)');
  sun.addColorStop(0.35, 'rgba(255,230,160,0.45)');
  sun.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, 512, 512);

  // fluffy cloud blobs
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  drawCloud(ctx, 80, 180, 1.1);
  drawCloud(ctx, 220, 140, 0.85);
  drawCloud(ctx, 360, 200, 1.0);
  drawCloud(ctx, 140, 260, 0.7);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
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

let _grass: THREE.CanvasTexture | null = null;
let _path: THREE.CanvasTexture | null = null;
let _wood: THREE.CanvasTexture | null = null;
const _stucco = new Map<string, THREE.CanvasTexture>();

export function makeGrassTexture(): THREE.CanvasTexture {
  if (_grass) return _grass;
  const [c, ctx] = canvas(256);
  // base green
  ctx.fillStyle = '#5fba52';
  ctx.fillRect(0, 0, 256, 256);

  // noise patches
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const shade = 80 + Math.random() * 80;
    const a = 0.08 + Math.random() * 0.18;
    ctx.fillStyle = `rgba(${shade * 0.45},${shade},${shade * 0.35},${a})`;
    ctx.fillRect(x, y, 2 + Math.random() * 4, 2 + Math.random() * 4);
  }

  // blade strokes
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

  // light clover dots
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = 'rgba(255,255,200,0.15)';
    ctx.beginPath();
    ctx.arc(Math.random() * 256, Math.random() * 256, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  _grass = toTexture(c, 18);
  _grass.userData.shared = true;
  return _grass;
}

export function makePathTexture(): THREE.CanvasTexture {
  if (_path) return _path;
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
  _path = toTexture(c, 6);
  _path.userData.shared = true;
  return _path;
}

export function makeWoodTexture(): THREE.CanvasTexture {
  if (_wood) return _wood;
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
