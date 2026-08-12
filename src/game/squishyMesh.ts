import * as THREE from 'three';
import { COLOR_HEX, SIZE_SCALE } from '../data/catalog';
import type { Squishy } from '../data/types';
import { getSpeciesTexture } from './assets';
import { makeOutlineTexture } from './squishyArt';

/**
 * Squishy = unique species dumpling sprite + soft ground contact + pattern FX.
 */
export function createSquishyMesh(squishy: Squishy): THREE.Group {
  const group = new THREE.Group();
  group.name = squishy.id;
  group.userData.squishyId = squishy.id;

  const scale = SIZE_SCALE[squishy.traits.size];
  const color = COLOR_HEX[squishy.traits.color];
  const isSparkle = squishy.traits.pattern === 'sparkle';
  const isRainbow = squishy.traits.color === 'rainbow';
  const soft = squishy.traits.softness;
  const art = getSpeciesTexture(squishy.traits.species);

  // Soft oval ground shadow
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.48 * scale, 28),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  shadow.scale.set(1.25, 1, 0.82);
  group.add(shadow);

  // Colored ground glow (stronger for rare / ultra)
  const glowOpacity =
    isSparkle || isRainbow ? 0.32 : soft === 'ultra' ? 0.22 : soft === 'super' ? 0.16 : 0.12;
  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(0.58 * scale, 28),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: glowOpacity,
      depthWrite: false,
    }),
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.03;
  group.add(glow);

  // Soft tinted outline halo behind body
  const outlineTex = makeOutlineTexture(color);
  const outlineMat = new THREE.SpriteMaterial({
    map: outlineTex,
    transparent: true,
    depthWrite: false,
    opacity: isRainbow || isSparkle ? 0.85 : 0.55,
    color: 0xffffff,
  });
  const outline = new THREE.Sprite(outlineMat);
  const outlineS = 1.85 * scale;
  outline.scale.set(outlineS, outlineS, 1);
  outline.position.y = 0.72 * scale;
  outline.name = 'outline';
  group.add(outline);

  if (art) {
    // Cream art × trait dye — leave a little white so faces stay readable
    const tint = isRainbow
      ? new THREE.Color(0xffd0ec)
      : new THREE.Color(color).lerp(new THREE.Color(0xffffff), soft === 'ultra' ? 0.08 : 0.18);
    const spriteMat = new THREE.SpriteMaterial({
      map: art,
      transparent: true,
      depthWrite: false,
      alphaTest: 0.02,
      color: tint,
      sizeAttenuation: true,
    });
    const sprite = new THREE.Sprite(spriteMat);
    const s = 1.65 * scale;
    sprite.scale.set(s, s, 1);
    sprite.position.y = 0.78 * scale;
    sprite.name = 'body';
    group.add(sprite);
  } else {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: soft === 'ultra' ? 0.25 : 0.4,
      metalness: 0.04,
      emissive: color,
      emissiveIntensity: isSparkle ? 0.2 : 0.06,
    });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 28, 20), mat);
    body.castShadow = true;
    body.receiveShadow = true;
    body.scale.setScalar(scale);
    body.position.y = 0.55 * scale;
    body.name = 'body';
    group.add(body);
  }

  // Pattern accents
  if (squishy.traits.pattern === 'spots' || isSparkle) {
    const n = isSparkle ? 10 : 6;
    const spotMat = new THREE.MeshStandardMaterial({
      color: isSparkle ? 0xfff0a0 : 0xffffff,
      roughness: 0.28,
      transparent: true,
      opacity: isSparkle ? 0.9 : 0.55,
      emissive: isSparkle ? 0xffe080 : 0xffffff,
      emissiveIntensity: isSparkle ? 0.45 : 0.08,
    });
    const orbit = new THREE.Group();
    orbit.name = 'orbit';
    for (let i = 0; i < n; i++) {
      const spot = new THREE.Mesh(
        new THREE.SphereGeometry((isSparkle ? 0.05 : 0.065) * scale, 10, 10),
        spotMat,
      );
      const a = (i / n) * Math.PI * 2;
      const r = 0.78 * scale;
      spot.position.set(Math.cos(a) * r, 0.75 * scale + Math.sin(a * 2) * 0.14, Math.sin(a) * r);
      orbit.add(spot);
    }
    group.add(orbit);
  }

  if (squishy.traits.pattern === 'stripes') {
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.4,
      transparent: true,
      opacity: 0.38,
    });
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.5 * scale, 0.035 * scale, 8, 32),
        stripeMat,
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.42 * scale + i * 0.22 * scale;
      group.add(ring);
    }
  }

  if (squishy.traits.pattern === 'hearts') {
    const orbit = new THREE.Group();
    orbit.name = 'orbit';
    for (let i = 0; i < 6; i++) {
      const heart = makeMiniHeartSprite();
      const a = (i / 6) * Math.PI * 2;
      const r = 0.72 * scale;
      heart.position.set(Math.cos(a) * r, 0.9 * scale, Math.sin(a) * r);
      heart.scale.set(0.32 * scale, 0.32 * scale, 1);
      orbit.add(heart);
    }
    group.add(orbit);
  }

  if (squishy.traits.pattern === 'swirls') {
    const swirlMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.3,
      transparent: true,
      opacity: 0.45,
      emissive: 0xffc0e0,
      emissiveIntensity: 0.2,
    });
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.55 * scale + i * 0.1, 0.038 * scale, 8, 36),
        swirlMat,
      );
      ring.rotation.x = Math.PI / 2 + i * 0.4;
      ring.rotation.z = i * 0.7;
      ring.position.y = 0.58 * scale + i * 0.16 * scale;
      group.add(ring);
    }
  }

  if (isRainbow || (isSparkle && soft === 'ultra') || soft === 'ultra') {
    const crown = new THREE.Mesh(
      new THREE.ConeGeometry(0.12 * scale, 0.22 * scale, 5),
      new THREE.MeshStandardMaterial({
        color: isRainbow || isSparkle ? 0xffd700 : 0xffe8f4,
        metalness: isRainbow || isSparkle ? 0.75 : 0.15,
        roughness: 0.28,
        emissive: isRainbow || isSparkle ? 0xffaa00 : 0xffb0d0,
        emissiveIntensity: 0.35,
      }),
    );
    crown.position.y = 1.62 * scale;
    crown.name = 'crown';
    group.add(crown);
  }

  const label = makeNameSprite(squishy.name, color);
  label.position.y = 1.62 * scale;
  group.add(label);

  group.position.set(squishy.x, 0, squishy.z);
  group.userData.bobPhase = Math.random() * Math.PI * 2;
  group.userData.walkPhase = Math.random() * Math.PI * 2;
  group.userData.scale = scale;
  group.userData.wanderAngle = Math.random() * Math.PI * 2;
  group.userData.wanderTimer = 1 + Math.random() * 3;
  group.userData.idleTimer = 0;
  group.userData.faceDir = 1;
  group.userData.faceSmoothed = 1;
  group.userData.isRainbow = isRainbow;
  group.userData.softness = soft;

  return group;
}

function makeNameSprite(name: string, accent: number): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);

  ctx.fillStyle = 'rgba(40,20,50,0.22)';
  roundRect(ctx, 28, 16, 204, 38, 14);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,250,252,0.96)';
  roundRect(ctx, 24, 12, 208, 40, 14);
  ctx.fill();

  ctx.fillStyle = '#' + accent.toString(16).padStart(6, '0');
  roundRect(ctx, 24, 12, 7, 40, 4);
  ctx.fill();

  ctx.fillStyle = '#3a2048';
  ctx.font = 'bold 22px Fredoka, Nunito, system-ui, sans-serif';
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

export function updateSquishyMesh(
  mesh: THREE.Group,
  dt: number,
  time: number,
  _camera?: THREE.Camera,
  opts?: { playerX: number; playerZ: number; happiness: number },
): void {
  const scale = (mesh.userData.scale as number) || 1;
  const body = mesh.getObjectByName('body');
  const outline = mesh.getObjectByName('outline');
  const orbit = mesh.getObjectByName('orbit');
  const crown = mesh.getObjectByName('crown');
  const happiness = opts?.happiness ?? 70;

  let idleTimer = (mesh.userData.idleTimer as number) || 0;
  if (idleTimer > 0) {
    idleTimer -= dt;
    mesh.userData.idleTimer = idleTimer;
  } else {
    mesh.userData.wanderTimer = (mesh.userData.wanderTimer as number) - dt;
    if (mesh.userData.wanderTimer <= 0) {
      if (opts && happiness >= 75 && Math.random() < 0.4) {
        const dx = opts.playerX - mesh.position.x;
        const dz = opts.playerZ - mesh.position.z;
        mesh.userData.wanderAngle = Math.atan2(dz, dx);
        mesh.userData.wanderTimer = 1.2 + Math.random() * 1.5;
      } else if (Math.random() < 0.35 || happiness < 40) {
        mesh.userData.idleTimer = happiness < 40 ? 1.5 + Math.random() * 2 : 0.8 + Math.random() * 1.8;
        mesh.userData.wanderTimer = 0.1;
      } else {
        mesh.userData.wanderAngle = Math.random() * Math.PI * 2;
        mesh.userData.wanderTimer = 1.5 + Math.random() * 3.5;
      }
    }
  }

  const moving = idleTimer <= 0;
  const speedMul = happiness < 40 ? 0.45 : happiness >= 85 ? 1.15 : 1;
  const speed = moving ? 0.65 * speedMul : 0;
  const ang = mesh.userData.wanderAngle as number;
  const vx = Math.cos(ang) * speed;
  const vz = Math.sin(ang) * speed;

  if (moving) {
    mesh.position.x += vx * dt;
    mesh.position.z += vz * dt;
  }

  const maxR = 18;
  const r = Math.hypot(mesh.position.x, mesh.position.z + 8);
  if (r > maxR) {
    mesh.position.x *= 0.98;
    mesh.position.z = (mesh.position.z + 8) * 0.98 - 8;
    mesh.userData.wanderAngle = Math.atan2(-mesh.position.z - 8, -mesh.position.x);
  }

  if (moving && Math.abs(vx) > 0.05) {
    mesh.userData.faceDir = vx >= 0 ? 1 : -1;
  }
  let face = (mesh.userData.faceSmoothed as number) ?? 1;
  const targetFace = (mesh.userData.faceDir as number) ?? 1;
  face = THREE.MathUtils.lerp(face, targetFace, Math.min(1, dt * 10));
  if (Math.abs(face) < 0.15) face = targetFace * 0.15;
  mesh.userData.faceSmoothed = face;

  let walkPhase = (mesh.userData.walkPhase as number) || 0;
  let bobY: number;
  let squashY: number;
  let stretchX: number;
  let lean = 0;

  if (moving) {
    walkPhase += dt * (11 * speedMul);
    mesh.userData.walkPhase = walkPhase;
    const hop = Math.abs(Math.sin(walkPhase));
    bobY = hop * 0.16 * scale * (happiness >= 80 ? 1.2 : 1);
    const land = 1 - hop;
    squashY = 1 - land * 0.14 + hop * 0.1;
    stretchX = 1 + land * 0.12 - hop * 0.07;
    lean = face * 0.14;
  } else {
    const breath = Math.sin(time * 2.2 + (mesh.userData.bobPhase as number));
    bobY = breath * 0.035 * scale;
    squashY = 1 + breath * 0.04;
    stretchX = 1 - breath * 0.025;
    lean = Math.sin(time * 1.1 + (mesh.userData.bobPhase as number)) * 0.045;
    if (happiness < 40) {
      bobY -= 0.045 * scale;
      squashY *= 0.94;
    }
    mesh.userData.walkPhase = walkPhase;
  }

  const bodyS = 1.65 * scale;
  if (body instanceof THREE.Sprite) {
    body.position.y = 0.78 * scale + bobY;
    body.scale.set(bodyS * stretchX * face, bodyS * squashY, 1);
    const mat = body.material as THREE.SpriteMaterial;
    mat.rotation = lean;
    if (mesh.userData.isRainbow) {
      mat.color.setHSL((time * 0.12) % 1, 0.5, 0.88);
    }
  } else if (body) {
    body.position.y = 0.55 * scale + bobY;
    body.scale.set(scale * stretchX, scale * squashY, scale * stretchX);
    if (mesh.userData.isRainbow && body instanceof THREE.Mesh) {
      const mat = body.material as THREE.MeshStandardMaterial;
      if (mat?.color) {
        mat.color.setHSL((time * 0.12) % 1, 0.65, 0.62);
        mat.emissive.copy(mat.color);
      }
    }
  }

  if (outline instanceof THREE.Sprite) {
    const os = 1.85 * scale;
    outline.position.y = 0.72 * scale + bobY * 0.9;
    outline.scale.set(os * stretchX * Math.abs(face), os * squashY, 1);
    const om = outline.material as THREE.SpriteMaterial;
    om.rotation = lean * 0.6;
    om.opacity = 0.45 + Math.sin(time * 2.5 + (mesh.userData.bobPhase as number)) * 0.08;
  }

  if (orbit) {
    orbit.rotation.y = time * 1.25;
    orbit.position.y = bobY * 0.55;
  }

  if (crown) {
    crown.position.y = 1.62 * scale + bobY + Math.sin(time * 3) * 0.045;
    crown.rotation.y = time * 1.6;
  }
}

function makeMiniHeartSprite(): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 48, 48);
  ctx.font = '36px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('💗', 24, 26);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  return new THREE.Sprite(mat);
}
