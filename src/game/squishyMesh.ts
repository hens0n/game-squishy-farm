import * as THREE from 'three';
import { COLOR_HEX, SIZE_SCALE, SPECIES_EMOJI } from '../data/catalog';
import type { Squishy } from '../data/types';
import { getSpeciesTexture } from './assets';

function makeFaceTexture(species: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.beginPath();
  ctx.ellipse(64, 70, 48, 40, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#2a1a30';
  ctx.beginPath();
  ctx.ellipse(42, 58, 8, 10, 0, 0, Math.PI * 2);
  ctx.ellipse(86, 58, 8, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(45, 54, 3, 0, Math.PI * 2);
  ctx.arc(89, 54, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,120,150,0.35)';
  ctx.beginPath();
  ctx.ellipse(28, 72, 10, 6, 0, 0, Math.PI * 2);
  ctx.ellipse(100, 72, 10, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#2a1a30';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(64, 78, 16, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  ctx.font = '22px serif';
  ctx.textAlign = 'center';
  ctx.fillText(SPECIES_EMOJI[species as keyof typeof SPECIES_EMOJI] ?? '🫧', 64, 30);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSquishyMesh(squishy: Squishy): THREE.Group {
  const group = new THREE.Group();
  group.name = squishy.id;
  group.userData.squishyId = squishy.id;

  const scale = SIZE_SCALE[squishy.traits.size];
  const color = COLOR_HEX[squishy.traits.color];
  const isSparkle = squishy.traits.pattern === 'sparkle';
  const isRainbow = squishy.traits.color === 'rainbow';

  // soft blob shadow
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.45 * scale, 20),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  // soft colored plinth glow
  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(0.55 * scale, 24),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: isSparkle || isRainbow ? 0.28 : 0.14,
      depthWrite: false,
    }),
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.04;
  group.add(glow);

  const art = getSpeciesTexture(squishy.traits.species);

  if (art) {
    // Main visual: Imagine mascot as a standing sprite with soft tint
    const tint = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45);
    const spriteMat = new THREE.SpriteMaterial({
      map: art,
      transparent: true,
      depthWrite: false,
      color: tint,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(1.55 * scale, 1.55 * scale, 1);
    sprite.position.y = 0.85 * scale;
    sprite.name = 'body';
    group.add(sprite);

    // soft 3D volume behind art so they still cast a bit of presence
    const cushion = new THREE.Mesh(
      new THREE.SphereGeometry(0.42 * scale, 18, 14),
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.35,
        metalness: 0.05,
        transparent: true,
        opacity: 0.22,
        emissive: color,
        emissiveIntensity: isSparkle ? 0.25 : 0.08,
      }),
    );
    cushion.position.y = 0.5 * scale;
    cushion.castShadow = true;
    cushion.name = 'cushion';
    group.add(cushion);
  } else {
    // Procedural fallback body
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.35,
      metalness: 0.05,
      emissive: color,
      emissiveIntensity: isSparkle ? 0.18 : 0.05,
    });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.52, 28, 20), mat);
    body.castShadow = true;
    body.receiveShadow = true;
    body.scale.setScalar(scale);
    body.position.y = 0.55 * scale;
    body.name = 'body';
    group.add(body);

    const faceTex = makeFaceTexture(squishy.traits.species);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(0.55 * scale, 0.55 * scale),
      new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, depthWrite: false }),
    );
    face.position.set(0, 0.6 * scale, 0.48 * scale);
    group.add(face);
  }

  // pattern accents (orbit dots for spots / sparkle)
  if (squishy.traits.pattern === 'spots' || isSparkle) {
    const n = isSparkle ? 8 : 5;
    const spotMat = new THREE.MeshStandardMaterial({
      color: isSparkle ? 0xfff0a0 : 0xffffff,
      roughness: 0.3,
      transparent: true,
      opacity: isSparkle ? 0.85 : 0.55,
      emissive: isSparkle ? 0xffe080 : 0x000000,
      emissiveIntensity: isSparkle ? 0.4 : 0,
    });
    const orbit = new THREE.Group();
    orbit.name = 'orbit';
    for (let i = 0; i < n; i++) {
      const spot = new THREE.Mesh(
        new THREE.SphereGeometry((isSparkle ? 0.05 : 0.07) * scale, 8, 8),
        spotMat,
      );
      const a = (i / n) * Math.PI * 2;
      const r = 0.7 * scale;
      spot.position.set(Math.cos(a) * r, 0.7 * scale + Math.sin(a * 2) * 0.15, Math.sin(a) * r);
      orbit.add(spot);
    }
    group.add(orbit);
  }

  if (squishy.traits.pattern === 'stripes') {
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.4,
      transparent: true,
      opacity: 0.35,
    });
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.48 * scale, 0.03 * scale, 8, 28),
        stripeMat,
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.4 * scale + i * 0.2 * scale;
      group.add(ring);
    }
  }

  // rarity crown for legendary-ish
  if (isRainbow || (isSparkle && squishy.traits.softness === 'ultra')) {
    const crown = new THREE.Mesh(
      new THREE.ConeGeometry(0.12 * scale, 0.22 * scale, 5),
      new THREE.MeshStandardMaterial({
        color: 0xffd700,
        metalness: 0.7,
        roughness: 0.25,
        emissive: 0xffaa00,
        emissiveIntensity: 0.3,
      }),
    );
    crown.position.y = 1.7 * scale;
    crown.name = 'crown';
    group.add(crown);
  }

  // name label
  const label = makeNameSprite(squishy.name, color);
  label.position.y = 1.75 * scale;
  group.add(label);

  group.position.set(squishy.x, 0, squishy.z);
  group.userData.bobPhase = Math.random() * Math.PI * 2;
  group.userData.scale = scale;
  group.userData.wanderAngle = Math.random() * Math.PI * 2;
  group.userData.wanderTimer = Math.random() * 3;

  return group;
}

function makeNameSprite(name: string, accent: number): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);

  ctx.fillStyle = 'rgba(40,20,50,0.2)';
  roundRect(ctx, 28, 16, 204, 38, 12);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,248,252,0.92)';
  roundRect(ctx, 24, 12, 208, 40, 12);
  ctx.fill();

  // accent edge
  ctx.fillStyle = '#' + accent.toString(16).padStart(6, '0');
  roundRect(ctx, 24, 12, 6, 40, 3);
  ctx.fill();

  ctx.fillStyle = '#3a2048';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 14), 132, 32);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.7, 0.42, 1);
  return sprite;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function updateSquishyMesh(mesh: THREE.Group, dt: number, time: number): void {
  const phase = (mesh.userData.bobPhase as number) + time * 2.5;
  const scale = (mesh.userData.scale as number) || 1;

  const body = mesh.getObjectByName('body');
  const cushion = mesh.getObjectByName('cushion');
  const orbit = mesh.getObjectByName('orbit');
  const crown = mesh.getObjectByName('crown');

  const bobY = Math.sin(phase) * 0.07;
  const squash = 1 + Math.sin(phase * 1.3) * 0.04;

  if (body instanceof THREE.Sprite) {
    body.position.y = 0.85 * scale + bobY;
    body.scale.set(1.55 * scale * (2 - squash), 1.55 * scale * squash, 1);
  } else if (body) {
    body.position.y = 0.55 * scale + bobY;
    body.scale.set(scale, scale * squash, scale);
  }

  if (cushion) {
    cushion.position.y = 0.5 * scale + bobY * 0.5;
    cushion.scale.setScalar(squash);
  }

  if (orbit) {
    orbit.rotation.y = time * 1.2;
    orbit.position.y = bobY * 0.5;
  }

  if (crown) {
    crown.position.y = 1.7 * scale + bobY + Math.sin(time * 3) * 0.04;
    crown.rotation.y = time * 1.5;
  }

  // gentle wander
  mesh.userData.wanderTimer = (mesh.userData.wanderTimer as number) - dt;
  if (mesh.userData.wanderTimer <= 0) {
    mesh.userData.wanderAngle = Math.random() * Math.PI * 2;
    mesh.userData.wanderTimer = 2 + Math.random() * 4;
  }
  const speed = 0.55;
  const ang = mesh.userData.wanderAngle as number;
  mesh.position.x += Math.cos(ang) * speed * dt;
  mesh.position.z += Math.sin(ang) * speed * dt;

  const maxR = 18;
  const r = Math.hypot(mesh.position.x, mesh.position.z + 8);
  if (r > maxR) {
    mesh.position.x *= 0.98;
    mesh.position.z = (mesh.position.z + 8) * 0.98 - 8;
    mesh.userData.wanderAngle = Math.atan2(-mesh.position.z - 8, -mesh.position.x);
  }

  // face travel direction lightly (sprites always face camera)
  if (!(body instanceof THREE.Sprite)) {
    mesh.rotation.y = ang + Math.PI / 2;
  }
}
