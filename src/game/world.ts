import * as THREE from 'three';
import { ZONE_DEFS } from '../data/catalog';
import {
  makeGrassTexture,
  makePathTexture,
  makeSkyTexture,
  makeStuccoTexture,
  makeWoodTexture,
} from './textures';

export type WorldHandles = {
  ground: THREE.Mesh;
  markers: THREE.Group;
  animatables: THREE.Object3D[];
};

const ZONE_COLORS: Record<string, number> = {
  workshop: 0xffb070,
  breeding: 0xff8ec8,
  market: 0xffd700,
  pasture: 0x7ef0c8,
};

export function buildWorld(scene: THREE.Scene): WorldHandles {
  const animatables: THREE.Object3D[] = [];

  // ── Sky dome ──────────────────────────────────────────
  const skyTex = makeSkyTexture();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(90, 48, 32),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false }),
  );
  scene.add(sky);
  scene.background = new THREE.Color(0x9ad4f5);
  scene.fog = new THREE.FogExp2(0xb8dcf0, 0.012);

  // ── Lights ────────────────────────────────────────────
  const hemi = new THREE.HemisphereLight(0xfff5e8, 0x4a8a40, 0.7);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff2d8, 1.45);
  sun.position.set(22, 34, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 90;
  sun.shadow.camera.left = -42;
  sun.shadow.camera.right = 42;
  sun.shadow.camera.top = 42;
  sun.shadow.camera.bottom = -42;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0xb0d0ff, 0.4);
  fill.position.set(-18, 12, -12);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffc8e0, 0.22);
  rim.position.set(0, 6, -20);
  scene.add(rim);

  // ── Ground ────────────────────────────────────────────
  const grassTex = makeGrassTexture();
  const groundGeo = new THREE.CircleGeometry(42, 96);
  // slight vertex color variation via noise on UVs already in texture
  const ground = new THREE.Mesh(
    groundGeo,
    new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.92,
      metalness: 0,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // darker outer ring (meadow edge)
  const outer = new THREE.Mesh(
    new THREE.RingGeometry(38, 48, 64),
    new THREE.MeshStandardMaterial({
      color: 0x4a9a48,
      roughness: 1,
      side: THREE.DoubleSide,
    }),
  );
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.02;
  outer.receiveShadow = true;
  scene.add(outer);

  // dirt paths to each zone
  const pathTex = makePathTexture();
  addPath(scene, pathTex, 0, 5, -12, -8); // to workshop
  addPath(scene, pathTex, 0, 5, 12, -8); // to pen
  addPath(scene, pathTex, 0, 5, 0, 14); // to market
  addPath(scene, pathTex, 0, 5, 0, -16); // to pasture

  // center yard circle
  const yard = new THREE.Mesh(
    new THREE.CircleGeometry(5.5, 48),
    new THREE.MeshStandardMaterial({
      map: grassTex,
      color: 0xc8f0a8,
      roughness: 0.9,
    }),
  );
  yard.rotation.x = -Math.PI / 2;
  yard.position.y = 0.015;
  yard.receiveShadow = true;
  scene.add(yard);

  // stone ring around yard
  const stones = new THREE.Mesh(
    new THREE.TorusGeometry(5.6, 0.12, 8, 48),
    new THREE.MeshStandardMaterial({ color: 0xc8c0b0, roughness: 0.85 }),
  );
  stones.rotation.x = Math.PI / 2;
  stones.position.y = 0.04;
  stones.receiveShadow = true;
  scene.add(stones);

  // ── Fence ─────────────────────────────────────────────
  addFence(scene);

  // ── Trees & bushes ────────────────────────────────────
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.2;
    const r = 24 + (i % 4) * 2.8 + Math.sin(i * 2.1) * 1.5;
    addTree(scene, Math.cos(a) * r, Math.sin(a) * r, 0.85 + (i % 5) * 0.12);
  }
  // a few closer accent trees
  addTree(scene, -18, 6, 1.1);
  addTree(scene, 17, 8, 0.95);
  addTree(scene, -8, 20, 1.05);
  addTree(scene, 10, -22, 0.9);

  for (let i = 0; i < 22; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 10 + Math.random() * 20;
    addBush(scene, Math.cos(a) * r, Math.sin(a) * r);
  }

  // ── Flowers & grass tufts ─────────────────────────────
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 3 + Math.random() * 24;
    addFlower(scene, Math.cos(a) * r, Math.sin(a) * r);
  }
  for (let i = 0; i < 80; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 2 + Math.random() * 30;
    addGrassTuft(scene, Math.cos(a) * r, Math.sin(a) * r);
  }

  // ── Floating clouds (parallax) ────────────────────────
  for (let i = 0; i < 8; i++) {
    const cloud = makeCloudMesh();
    cloud.position.set(
      (Math.random() - 0.5) * 70,
      14 + Math.random() * 8,
      (Math.random() - 0.5) * 70,
    );
    cloud.userData.drift = 0.15 + Math.random() * 0.25;
    cloud.userData.baseX = cloud.position.x;
    scene.add(cloud);
    animatables.push(cloud);
  }

  // ── Buildings ─────────────────────────────────────────
  const markers = new THREE.Group();
  scene.add(markers);

  addWorkshop(scene, -12, -8);
  addPen(scene, 12, -8, animatables);
  addMarket(scene, 0, 14, animatables);
  addPond(scene, 0, -16, animatables);
  addFarmhouse(scene, 0, 2);

  // zone floor markers — colored, soft glow
  for (const zone of ZONE_DEFS) {
    const color = ZONE_COLORS[zone.id] ?? 0xffffff;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(zone.radius - 0.28, zone.radius, 48),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(zone.x, 0.06, zone.z);
    ring.userData.pulse = Math.random() * Math.PI * 2;
    markers.add(ring);
    animatables.push(ring);

    // soft disc fill
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(zone.radius - 0.3, 40),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.08,
        side: THREE.DoubleSide,
      }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(zone.x, 0.04, zone.z);
    markers.add(disc);

    const label = makeWorldLabel(zone.label, color);
    label.position.set(zone.x, 3.4, zone.z);
    markers.add(label);
  }

  // ambient sparkles (fireflies)
  const sparkles = makeSparkleField();
  scene.add(sparkles);
  animatables.push(sparkles);

  return { ground, markers, animatables };
}

export function updateWorld(animatables: THREE.Object3D[], time: number): void {
  for (const obj of animatables) {
    if (obj.userData.drift != null) {
      obj.position.x = (obj.userData.baseX as number) + Math.sin(time * (obj.userData.drift as number)) * 6;
      obj.position.y += Math.sin(time * 0.4 + obj.position.x) * 0.002;
    }
    if (obj.userData.pulse != null) {
      const mat = (obj as THREE.Mesh).material as THREE.MeshBasicMaterial;
      if (mat?.opacity != null) {
        mat.opacity = 0.4 + Math.sin(time * 2 + (obj.userData.pulse as number)) * 0.18;
      }
    }
    if (obj.userData.spin) {
      obj.rotation.y += 0.01;
    }
    if (obj.userData.bobHeart) {
      obj.position.y = (obj.userData.baseY as number) + Math.sin(time * 2.2) * 0.12;
      obj.rotation.y = time * 0.8;
    }
    if (obj.userData.sparkleField) {
      obj.rotation.y = time * 0.05;
      const positions = (obj as THREE.Points).geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < positions.count; i++) {
        const y = positions.getY(i);
        positions.setY(i, 1.2 + Math.sin(time * 1.5 + i) * 0.35 + (i % 5) * 0.15);
        void y;
      }
      positions.needsUpdate = true;
    }
    if (obj.userData.water) {
      const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.08 + Math.sin(time * 1.8) * 0.04;
    }
  }
}

// ─── Paths ──────────────────────────────────────────────

function addPath(
  scene: THREE.Scene,
  tex: THREE.Texture,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  const midX = (x0 + x1) / 2;
  const midZ = (z0 + z1) / 2;
  const path = new THREE.Mesh(
    new THREE.PlaneGeometry(1.8, len),
    new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.95,
      metalness: 0,
    }),
  );
  path.rotation.x = -Math.PI / 2;
  path.rotation.z = -Math.atan2(dx, dz);
  path.position.set(midX, 0.025, midZ);
  path.receiveShadow = true;
  scene.add(path);
}

// ─── Fence ──────────────────────────────────────────────

function addFence(scene: THREE.Scene) {
  const wood = makeWoodTexture();
  const postMat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.8 });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xe8c898,
    map: wood,
    roughness: 0.75,
  });

  const count = 36;
  const radius = 30;
  const posts: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const p = new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius);
    posts.push(p);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.35, 8), postMat);
    post.position.set(p.x, 0.65, p.z);
    post.castShadow = true;
    post.receiveShadow = true;
    scene.add(post);

    // cap
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xd4a060 }),
    );
    cap.position.set(p.x, 1.35, p.z);
    scene.add(cap);
  }

  for (let i = 0; i < count; i++) {
    const a = posts[i]!;
    const b = posts[(i + 1) % count]!;
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const dist = a.distanceTo(b);
    for (const y of [0.45, 0.95]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, dist * 0.95), railMat);
      rail.position.set(mid.x, y, mid.z);
      rail.lookAt(b.x, y, b.z);
      rail.castShadow = true;
      scene.add(rail);
    }
  }
}

// ─── Vegetation ─────────────────────────────────────────

function addTree(scene: THREE.Scene, x: number, z: number, scale = 1) {
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x8b5a3c,
    roughness: 0.9,
    map: makeWoodTexture(),
  });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * scale, 0.28 * scale, 1.6 * scale, 8), trunkMat);
  trunk.position.set(x, 0.8 * scale, z);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  scene.add(trunk);

  const leafColors = [0x3f9e4a, 0x4cb05a, 0x2e8b3a, 0x5cb86a];
  const canopy = new THREE.Group();
  const layers = [
    { y: 2.0, r: 1.15, s: 1 },
    { y: 2.55, r: 0.9, s: 0.9 },
    { y: 3.0, r: 0.65, s: 0.75 },
    { y: 1.7, r: 0.7, s: 0.85, ox: 0.35 },
    { y: 1.75, r: 0.65, s: 0.8, ox: -0.3 },
  ];
  for (let i = 0; i < layers.length; i++) {
    const L = layers[i]!;
    const mat = new THREE.MeshStandardMaterial({
      color: leafColors[i % leafColors.length],
      roughness: 0.75,
    });
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(L.r * scale, 14, 12), mat);
    leaf.position.set(x + (L.ox ?? 0) * scale, L.y * scale, z);
    leaf.scale.y = L.s;
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    canopy.add(leaf);
  }
  scene.add(canopy);

  // fruit accents
  if (Math.random() > 0.45) {
    const fruitColor = Math.random() > 0.5 ? 0xff6b6b : 0xffd93d;
    for (let i = 0; i < 4; i++) {
      const fruit = new THREE.Mesh(
        new THREE.SphereGeometry(0.1 * scale, 8, 6),
        new THREE.MeshStandardMaterial({ color: fruitColor, roughness: 0.5 }),
      );
      const a = (i / 4) * Math.PI * 2;
      fruit.position.set(
        x + Math.cos(a) * 0.7 * scale,
        (2.0 + Math.random() * 0.5) * scale,
        z + Math.sin(a) * 0.7 * scale,
      );
      scene.add(fruit);
    }
  }
}

function addBush(scene: THREE.Scene, x: number, z: number) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x4aab55,
    roughness: 0.8,
  });
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.45 + Math.random() * 0.25, 10, 8), mat);
  b.position.set(x, 0.35, z);
  b.scale.y = 0.75;
  b.castShadow = true;
  scene.add(b);
  if (Math.random() > 0.5) {
    const b2 = b.clone();
    b2.position.x += 0.3;
    b2.scale.multiplyScalar(0.8);
    scene.add(b2);
  }
}

function addFlower(scene: THREE.Scene, x: number, z: number) {
  const colors = [0xff6eb4, 0xffe066, 0x8ec8ff, 0xc8a0ff, 0xff9f6e, 0xffffff];
  const color = colors[Math.floor(Math.random() * colors.length)]!;
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.03, 0.4, 5),
    new THREE.MeshStandardMaterial({ color: 0x3d9e4a }),
  );
  stem.position.set(x, 0.2, z);
  scene.add(stem);

  // center
  const center = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xfff0a0 }),
  );
  center.position.set(x, 0.42, z);
  scene.add(center);

  // petals
  const petalMat = new THREE.MeshStandardMaterial({ color, roughness: 0.55 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), petalMat);
    petal.position.set(x + Math.cos(a) * 0.1, 0.42, z + Math.sin(a) * 0.1);
    petal.scale.set(1, 0.5, 1.2);
    scene.add(petal);
  }
}

function addGrassTuft(scene: THREE.Scene, x: number, z: number) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x4aab40,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.35 + Math.random() * 0.15, 4), mat);
    blade.position.set(x + (Math.random() - 0.5) * 0.12, 0.18, z + (Math.random() - 0.5) * 0.12);
    blade.rotation.z = (Math.random() - 0.5) * 0.4;
    blade.rotation.x = (Math.random() - 0.5) * 0.2;
    scene.add(blade);
  }
}

function makeCloudMesh(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    transparent: true,
    opacity: 0.82,
    emissive: 0xffffff,
    emissiveIntensity: 0.08,
  });
  const parts = [
    [0, 0, 0, 1.4],
    [1.2, 0.1, 0.2, 1.1],
    [-1.1, 0.05, -0.15, 1.0],
    [0.3, 0.45, 0, 0.9],
    [-0.4, 0.35, 0.2, 0.85],
  ] as const;
  for (const [px, py, pz, r] of parts) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
    m.position.set(px, py, pz);
    m.scale.y = 0.55;
    g.add(m);
  }
  g.scale.setScalar(1.2 + Math.random() * 0.8);
  return g;
}

// ─── Buildings ──────────────────────────────────────────

function addWorkshop(scene: THREE.Scene, x: number, z: number) {
  const wood = makeWoodTexture();
  const stucco = makeStuccoTexture('#e8a882');

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 2.5, 4.2),
    new THREE.MeshStandardMaterial({ map: stucco, roughness: 0.88 }),
  );
  base.position.set(x, 1.25, z);
  base.castShadow = true;
  base.receiveShadow = true;
  scene.add(base);

  // trim plinth
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(5.4, 0.25, 4.4),
    new THREE.MeshStandardMaterial({ map: wood, roughness: 0.8 }),
  );
  plinth.position.set(x, 0.12, z);
  plinth.castShadow = true;
  scene.add(plinth);

  // roof — warmer peach with overhang
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(4.0, 1.7, 4),
    new THREE.MeshStandardMaterial({ color: 0xffb090, roughness: 0.65 }),
  );
  roof.position.set(x, 3.35, z);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  scene.add(roof);

  // chimney + soft smoke puff
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 1.1, 0.55),
    new THREE.MeshStandardMaterial({ color: 0x9a9088, roughness: 0.9 }),
  );
  chimney.position.set(x + 1.5, 3.5, z - 0.9);
  chimney.castShadow = true;
  scene.add(chimney);

  // door with frame
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(1.25, 1.7, 0.12),
    new THREE.MeshStandardMaterial({ map: wood }),
  );
  frame.position.set(x, 0.85, z + 2.15);
  scene.add(frame);
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 1.5, 0.1),
    new THREE.MeshStandardMaterial({ color: 0x6b3f2a, roughness: 0.7 }),
  );
  door.position.set(x, 0.75, z + 2.22);
  scene.add(door);
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.7, roughness: 0.3 }),
  );
  knob.position.set(x + 0.35, 0.75, z + 2.3);
  scene.add(knob);

  // windows
  addWindow(scene, x - 1.5, 1.5, z + 2.12);
  addWindow(scene, x + 1.5, 1.5, z + 2.12);

  // workbench outside
  const bench = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.7, 0.7),
    new THREE.MeshStandardMaterial({ map: wood }),
  );
  bench.position.set(x + 3.2, 0.35, z + 0.5);
  bench.castShadow = true;
  scene.add(bench);

  // hanging sign board
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.7, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xfff0e0 }),
  );
  sign.position.set(x, 2.7, z + 2.3);
  scene.add(sign);
  const wrench = new THREE.Mesh(
    new THREE.TorusGeometry(0.18, 0.05, 8, 16, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.6, roughness: 0.4 }),
  );
  wrench.position.set(x, 2.7, z + 2.36);
  scene.add(wrench);
}

function addWindow(scene: THREE.Scene, x: number, y: number, z: number) {
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.7, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xfff8f0 }),
  );
  frame.position.set(x, y, z);
  scene.add(frame);
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.55, 0.05),
    new THREE.MeshStandardMaterial({
      color: 0xa8e0ff,
      transparent: true,
      opacity: 0.7,
      emissive: 0x88c8ff,
      emissiveIntensity: 0.15,
      roughness: 0.1,
      metalness: 0.2,
    }),
  );
  glass.position.set(x, y, z + 0.02);
  scene.add(glass);
  // cross
  const barH = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.05, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xfff8f0 }),
  );
  barH.position.set(x, y, z + 0.03);
  scene.add(barH);
  const barV = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.55, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xfff8f0 }),
  );
  barV.position.set(x, y, z + 0.03);
  scene.add(barV);
}

function addPen(scene: THREE.Scene, x: number, z: number, animatables: THREE.Object3D[]) {
  // soft pink heart-shaped-ish floor
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(4.4, 40),
    new THREE.MeshStandardMaterial({
      color: 0xf5e0f0,
      roughness: 0.95,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(x, 0.03, z);
  floor.receiveShadow = true;
  scene.add(floor);

  // inner clover patch
  const soft = new THREE.Mesh(
    new THREE.CircleGeometry(3.2, 32),
    new THREE.MeshStandardMaterial({ color: 0xd8f0a0, roughness: 1 }),
  );
  soft.rotation.x = -Math.PI / 2;
  soft.position.set(x, 0.04, z);
  scene.add(soft);

  const railMat = new THREE.MeshStandardMaterial({
    color: 0xffb0d0,
    roughness: 0.55,
    emissive: 0xff8ec8,
    emissiveIntensity: 0.08,
  });
  const postMat = new THREE.MeshStandardMaterial({ color: 0xffd0e8, roughness: 0.6 });

  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.15, 8), postMat);
    post.position.set(x + Math.cos(a) * 4.1, 0.55, z + Math.sin(a) * 4.1);
    post.castShadow = true;
    scene.add(post);

    // heart topper on posts
    if (i % 4 === 0) {
      const top = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0xff6eb4, emissive: 0xff6eb4, emissiveIntensity: 0.25 }),
      );
      top.position.set(x + Math.cos(a) * 4.1, 1.2, z + Math.sin(a) * 4.1);
      scene.add(top);
    }
  }

  // rails between posts
  for (let i = 0; i < 20; i++) {
    const a0 = (i / 20) * Math.PI * 2;
    const a1 = ((i + 1) / 20) * Math.PI * 2;
    const p0 = new THREE.Vector3(x + Math.cos(a0) * 4.1, 0.7, z + Math.sin(a0) * 4.1);
    const p1 = new THREE.Vector3(x + Math.cos(a1) * 4.1, 0.7, z + Math.sin(a1) * 4.1);
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    const dist = p0.distanceTo(p1);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, dist * 0.95), railMat);
    rail.position.copy(mid);
    rail.lookAt(p1);
    scene.add(rail);
  }

  // floating heart
  const heartGroup = new THREE.Group();
  const heartMat = new THREE.MeshStandardMaterial({
    color: 0xff5aa8,
    emissive: 0xff6eb4,
    emissiveIntensity: 0.35,
    roughness: 0.4,
  });
  const h1 = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), heartMat);
  const h2 = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), heartMat);
  const h3 = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.5, 4), heartMat);
  h1.position.set(-0.18, 0.1, 0);
  h2.position.set(0.18, 0.1, 0);
  h3.rotation.x = Math.PI;
  h3.position.set(0, -0.2, 0);
  heartGroup.add(h1, h2, h3);
  heartGroup.position.set(x, 2.4, z);
  heartGroup.userData.bobHeart = true;
  heartGroup.userData.baseY = 2.4;
  scene.add(heartGroup);
  animatables.push(heartGroup);

  // soft pillows on ground
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const pillow = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 12, 10),
      new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0xffc0e0 : 0xc8b0ff,
        roughness: 0.9,
      }),
    );
    pillow.scale.y = 0.4;
    pillow.position.set(x + Math.cos(a) * 1.8, 0.12, z + Math.sin(a) * 1.8);
    pillow.castShadow = true;
    scene.add(pillow);
  }
}

function addMarket(scene: THREE.Scene, x: number, z: number, animatables: THREE.Object3D[]) {
  const wood = makeWoodTexture();

  // platform
  const platform = new THREE.Mesh(
    new THREE.BoxGeometry(5.5, 0.25, 3.2),
    new THREE.MeshStandardMaterial({ map: wood, roughness: 0.85 }),
  );
  platform.position.set(x, 0.12, z);
  platform.receiveShadow = true;
  platform.castShadow = true;
  scene.add(platform);

  const counter = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 1.0, 1.4),
    new THREE.MeshStandardMaterial({ map: wood, color: 0xe8c898 }),
  );
  counter.position.set(x, 0.7, z);
  counter.castShadow = true;
  scene.add(counter);

  // striped awning
  const awningColors = [0xff8ec8, 0xffffff, 0xff8ec8, 0xffffff, 0xff8ec8];
  for (let i = 0; i < 5; i++) {
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.88, 0.1, 2.4),
      new THREE.MeshStandardMaterial({ color: awningColors[i], roughness: 0.7 }),
    );
    stripe.position.set(x - 1.76 + i * 0.88, 2.35, z + 0.15);
    stripe.rotation.x = -0.15;
    stripe.castShadow = true;
    scene.add(stripe);
  }

  // poles
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xf5e6c8, map: wood });
  for (const dx of [-2.0, 2.0]) {
    for (const dz of [-0.9, 0.9]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 2.3, 8), poleMat);
      pole.position.set(x + dx, 1.15, z + dz);
      pole.castShadow = true;
      scene.add(pole);
    }
  }

  // goods on counter
  const goods = [
    { c: 0xff8ec8, x: -1.2 },
    { c: 0x7ef0c8, x: -0.4 },
    { c: 0xc8a0ff, x: 0.4 },
    { c: 0xffe866, x: 1.2 },
  ];
  for (const g of goods) {
    const item = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 12, 10),
      new THREE.MeshStandardMaterial({
        color: g.c,
        roughness: 0.4,
        emissive: g.c,
        emissiveIntensity: 0.1,
      }),
    );
    item.position.set(x + g.x, 1.4, z);
    item.castShadow = true;
    scene.add(item);
  }

  // spinning gold coin sign
  const coin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.45, 0.1, 24),
    new THREE.MeshStandardMaterial({
      color: 0xffd700,
      metalness: 0.75,
      roughness: 0.25,
      emissive: 0xffaa00,
      emissiveIntensity: 0.25,
    }),
  );
  coin.rotation.x = Math.PI / 2;
  coin.position.set(x, 3.0, z);
  coin.userData.spin = true;
  coin.castShadow = true;
  scene.add(coin);
  animatables.push(coin);

  // $ emboss approximation — small torus
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.18, 0.04, 8, 16),
    new THREE.MeshStandardMaterial({ color: 0xffee88, metalness: 0.6, roughness: 0.3 }),
  );
  ring.position.set(x, 3.0, z + 0.06);
  scene.add(ring);
}

function addPond(scene: THREE.Scene, x: number, z: number, animatables: THREE.Object3D[]) {
  // sandy bank
  const bank = new THREE.Mesh(
    new THREE.CircleGeometry(4.6, 40),
    new THREE.MeshStandardMaterial({ color: 0xe0d0a0, roughness: 1 }),
  );
  bank.rotation.x = -Math.PI / 2;
  bank.position.set(x, 0.02, z);
  bank.receiveShadow = true;
  scene.add(bank);

  // water layers for depth
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(3.6, 48),
    new THREE.MeshStandardMaterial({
      color: 0x4ec4e8,
      roughness: 0.12,
      metalness: 0.45,
      transparent: true,
      opacity: 0.82,
      emissive: 0x3aa8d0,
      emissiveIntensity: 0.1,
    }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(x, 0.06, z);
  water.userData.water = true;
  scene.add(water);
  animatables.push(water);

  // lily pads
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    const pad = new THREE.Mesh(
      new THREE.CircleGeometry(0.35 + Math.random() * 0.15, 12),
      new THREE.MeshStandardMaterial({ color: 0x4caf60, roughness: 0.7, side: THREE.DoubleSide }),
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(x + Math.cos(a) * 1.8, 0.08, z + Math.sin(a) * 1.8);
    scene.add(pad);

    if (i % 2 === 0) {
      const flower = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0xff8ec8, emissive: 0xff8ec8, emissiveIntensity: 0.15 }),
      );
      flower.position.set(pad.position.x, 0.15, pad.position.z);
      scene.add(flower);
    }
  }

  // reeds
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 3.4 + Math.random() * 0.8;
    const reed = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.04, 0.9 + Math.random() * 0.4, 5),
      new THREE.MeshStandardMaterial({ color: 0x5a9e48 }),
    );
    reed.position.set(x + Math.cos(a) * r, 0.45, z + Math.sin(a) * r);
    reed.rotation.z = (Math.random() - 0.5) * 0.25;
    scene.add(reed);
  }

  // rocks
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.25 + Math.random() * 0.15, 0),
      new THREE.MeshStandardMaterial({ color: 0xb0a898, roughness: 0.9 }),
    );
    rock.position.set(x + Math.cos(a) * 4.0, 0.12, z + Math.sin(a) * 4.0);
    rock.rotation.set(Math.random(), Math.random(), Math.random());
    rock.castShadow = true;
    scene.add(rock);
  }
}

function addFarmhouse(scene: THREE.Scene, x: number, z: number) {
  const stucco = makeStuccoTexture('#fff5e8');
  const wood = makeWoodTexture();

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 2.7, 3.6),
    new THREE.MeshStandardMaterial({ map: stucco, roughness: 0.88 }),
  );
  body.position.set(x, 1.35, z);
  body.castShadow = true;
  body.receiveShadow = true;
  scene.add(body);

  // porch roof overhang
  const porch = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.12, 1.2),
    new THREE.MeshStandardMaterial({ color: 0xe8d8c0, map: wood }),
  );
  porch.position.set(x, 2.2, z + 2.2);
  porch.castShadow = true;
  scene.add(porch);

  for (const dx of [-1.2, 1.2]) {
    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.09, 2.1, 8),
      new THREE.MeshStandardMaterial({ map: wood }),
    );
    col.position.set(x + dx, 1.05, z + 2.4);
    col.castShadow = true;
    scene.add(col);
  }

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(3.5, 1.9, 4),
    new THREE.MeshStandardMaterial({ color: 0xe07070, roughness: 0.65 }),
  );
  roof.position.set(x, 3.55, z);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  scene.add(roof);

  // chimney
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 1.0, 0.5),
    new THREE.MeshStandardMaterial({ color: 0xa89080 }),
  );
  chimney.position.set(x - 1.2, 3.8, z - 0.6);
  scene.add(chimney);

  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 1.5, 0.1),
    new THREE.MeshStandardMaterial({ color: 0x6b3f2a, map: wood }),
  );
  door.position.set(x, 0.75, z + 1.85);
  scene.add(door);

  addWindow(scene, x - 1.2, 1.6, z + 1.82);
  addWindow(scene, x + 1.2, 1.6, z + 1.82);

  // flower boxes
  for (const dx of [-1.2, 1.2]) {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.2, 0.25),
      new THREE.MeshStandardMaterial({ color: 0xc07040 }),
    );
    box.position.set(x + dx, 1.15, z + 1.95);
    scene.add(box);
    const bloom = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xff6eb4 }),
    );
    bloom.position.set(x + dx, 1.35, z + 1.95);
    scene.add(bloom);
  }

  // welcome mat
  const mat = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.04, 0.6),
    new THREE.MeshStandardMaterial({ color: 0xd08060 }),
  );
  mat.position.set(x, 0.03, z + 2.4);
  scene.add(mat);
}

function makeSparkleField(): THREE.Points {
  const count = 40;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 5 + Math.random() * 22;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = 1 + Math.random() * 3;
    positions[i * 3 + 2] = Math.sin(a) * r;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xffe8a0,
    size: 0.18,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.userData.sparkleField = true;
  return pts;
}

function makeWorldLabel(text: string, accent: number): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 384, 96);

  // soft shadow
  ctx.fillStyle = 'rgba(40,20,60,0.25)';
  roundRect(ctx, 28, 22, 332, 58, 20);
  ctx.fill();

  // pill
  const grad = ctx.createLinearGradient(0, 16, 0, 80);
  grad.addColorStop(0, 'rgba(255,252,255,0.95)');
  grad.addColorStop(1, 'rgba(255,240,248,0.92)');
  ctx.fillStyle = grad;
  roundRect(ctx, 24, 16, 336, 58, 20);
  ctx.fill();

  // accent bar
  const col = '#' + accent.toString(16).padStart(6, '0');
  ctx.fillStyle = col;
  roundRect(ctx, 24, 16, 10, 58, 4);
  ctx.fill();

  ctx.fillStyle = '#3a2048';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 200, 46);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.0, 1.0, 1);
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
