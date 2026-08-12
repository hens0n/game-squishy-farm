import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ZONE_DEFS } from '../data/catalog';
import { getEnvTexture } from './assets';
import {
  BUSH_KEYS,
  FENCE_KEYS,
  FLOWER_KEYS,
  GRASS_KEYS,
  MARKET_GOODS,
  PATH_KEYS,
  ROCK_KEYS,
  TREE_KEYS,
  hasModel,
  placeAny,
  placeFirst,
  placeModel,
  type ModelKey,
} from './models';
import {
  makeGrassTexture,
  makeLeavesTexture,
  makePathTexture,
  makeSkyTexture,
  makeStuccoTexture,
  makeWoodTexture,
} from './textures';

/** Deterministic-ish scatter (avoids Math.random thrash on rebuild) */
function hash2(i: number, salt = 0): number {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export type WorldHandles = {
  ground: THREE.Mesh;
  markers: THREE.Group;
  animatables: THREE.Object3D[];
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  fill: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
  pinkFill: THREE.PointLight;
  sky: THREE.Mesh;
  sparkles: THREE.Object3D;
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
    new THREE.SphereGeometry(110, 64, 40),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false }),
  );
  scene.add(sky);
  scene.background = new THREE.Color(0x7ec8f0);
  scene.fog = new THREE.FogExp2(0xc8e4f5, 0.0085);

  // ── Lights — warm golden hour farm ────────────────────
  const hemi = new THREE.HemisphereLight(0xfff4e8, 0x4a8a48, 0.72);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff0d8, 2.05);
  sun.position.set(28, 38, 16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 100;
  sun.shadow.camera.left = -48;
  sun.shadow.camera.right = 48;
  sun.shadow.camera.top = 48;
  sun.shadow.camera.bottom = -48;
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2.5;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0xa8c8ff, 0.42);
  fill.position.set(-22, 14, -14);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffb8d8, 0.38);
  rim.position.set(0, 8, -24);
  scene.add(rim);

  const pinkFill = new THREE.PointLight(0xffb0d0, 0.55, 50, 2);
  pinkFill.position.set(0, 5, 0);
  scene.add(pinkFill);

  const porch = new THREE.PointLight(0xffe0a8, 0.45, 22, 2);
  porch.position.set(0, 3.4, 3.8);
  scene.add(porch);

  // warm workshop glow
  const barnLight = new THREE.PointLight(0xffb070, 0.55, 16, 2);
  barnLight.position.set(-12, 3.2, -8);
  scene.add(barnLight);

  // market lantern
  const marketLight = new THREE.PointLight(0xffd080, 0.5, 14, 2);
  marketLight.position.set(0, 3.5, 14);
  scene.add(marketLight);

  // ── Ground ────────────────────────────────────────────
  const grassTex = makeGrassTexture();
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(46, 96),
    new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.92,
      metalness: 0,
      color: 0xe8f8d8,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // darker outer meadow
  const outer = new THREE.Mesh(
    new THREE.RingGeometry(40, 58, 72),
    new THREE.MeshStandardMaterial({
      color: 0x3d8a42,
      roughness: 1,
      side: THREE.DoubleSide,
    }),
  );
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.03;
  outer.receiveShadow = true;
  scene.add(outer);

  // soft rolling hills at horizon
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.15;
    const r = 44 + hash2(i, 1) * 6;
    if (
      !placeModel(scene, 'kHills', Math.cos(a) * r, Math.sin(a) * r, {
        scale: 1.4 + hash2(i, 2) * 0.8,
        rotY: a + Math.PI,
        y: -0.4,
      })
    ) {
      const hill = new THREE.Mesh(
        new THREE.SphereGeometry(4 + hash2(i) * 3, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0x4a9a48, roughness: 1 }),
      );
      hill.position.set(Math.cos(a) * r, -1.2, Math.sin(a) * r);
      hill.scale.y = 0.35;
      hill.receiveShadow = true;
      scene.add(hill);
    }
  }

  // dirt paths to each zone
  const pathTex = makePathTexture();
  addPath(scene, pathTex, 0, 5, -12, -8);
  addPath(scene, pathTex, 0, 5, 12, -8);
  addPath(scene, pathTex, 0, 5, 0, 14);
  addPath(scene, pathTex, 0, 5, 0, -16);
  // stone path accents
  addStonePathRing(scene);

  // center yard — lighter grass
  const yard = new THREE.Mesh(
    new THREE.CircleGeometry(6.2, 56),
    new THREE.MeshStandardMaterial({
      map: grassTex,
      color: 0xd0ffb0,
      roughness: 0.88,
    }),
  );
  yard.rotation.x = -Math.PI / 2;
  yard.position.y = 0.015;
  yard.receiveShadow = true;
  scene.add(yard);

  // stone ring around yard
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    placeAny(scene, PATH_KEYS, Math.cos(a) * 6.0, Math.sin(a) * 6.0, {
      scale: 0.55 + hash2(i, 3) * 0.25,
      rotY: a,
      y: 0.01,
    });
  }
  placeFirst(scene, ['pfPathRound', 'kPathStoneCircle'], 0, 0, { scale: 1.35, y: 0.02 });

  // ── Perimeter fence (Kenney + procedural fallback) ───
  addFence(scene);

  // ── Forest ring ───────────────────────────────────────
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2 + hash2(i, 4) * 0.2;
    const r = 26 + hash2(i, 5) * 8 + (i % 3) * 1.2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const scale = 1.15 + hash2(i, 6) * 0.55;
    if (!placeAny(scene, TREE_KEYS, x, z, { scale, rotY: a * 1.7 })) {
      addTree(scene, x, z, scale * 0.85);
    }
  }
  // closer accent grove
  const accents: [number, number, number][] = [
    [-18, 6, 1.35],
    [17, 8, 1.2],
    [-8, 20, 1.3],
    [10, -22, 1.15],
    [-20, -12, 1.25],
    [20, -6, 1.1],
    [-6, 12, 1.0],
    [14, 16, 1.15],
  ];
  for (const [x, z, s] of accents) {
    if (!placeAny(scene, TREE_KEYS, x, z, { scale: s })) addTree(scene, x, z, s);
  }

  // bushes
  for (let i = 0; i < 48; i++) {
    const a = hash2(i, 7) * Math.PI * 2;
    const r = 8 + hash2(i, 8) * 22;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.hypot(x, z) < 5.5) continue;
    if (!placeAny(scene, BUSH_KEYS, x, z, { scale: 0.85 + hash2(i, 9) * 0.55 })) {
      addBush(scene, x, z);
    }
  }

  // flowers — dense beds
  for (let i = 0; i < 120; i++) {
    const a = hash2(i, 10) * Math.PI * 2;
    const r = 3 + hash2(i, 11) * 26;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!placeAny(scene, FLOWER_KEYS, x, z, { scale: 0.9 + hash2(i, 12) * 0.4 })) {
      addFlower(scene, x, z);
    }
  }

  // grass tufts
  for (let i = 0; i < 140; i++) {
    const a = hash2(i, 13) * Math.PI * 2;
    const r = 2 + hash2(i, 14) * 32;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!placeAny(scene, GRASS_KEYS, x, z, { scale: 0.7 + hash2(i, 15) * 0.5 })) {
      addGrassTuft(scene, x, z);
    }
  }

  // rocks along perimeter
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2 + 0.1;
    const r = 31 + hash2(i, 16) * 5;
    placeAny(scene, ROCK_KEYS, Math.cos(a) * r, Math.sin(a) * r, {
      scale: 0.9 + hash2(i, 17) * 0.8,
    });
  }

  // ── Crop fields (pasture / workshop side) ─────────────
  addCropField(scene, -18, -16, 0.4);
  addCropField(scene, 16, -18, -0.5);
  addCropField(scene, 18, 8, 1.1);

  // ── Floating clouds ───────────────────────────────────
  for (let i = 0; i < 12; i++) {
    const cloud = makeCloudMesh();
    cloud.position.set((hash2(i, 20) - 0.5) * 80, 16 + hash2(i, 21) * 10, (hash2(i, 22) - 0.5) * 80);
    cloud.userData.drift = 0.12 + hash2(i, 23) * 0.28;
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
  addYardProps(scene);
  addAmbientDressing(scene);

  // zone floor markers — colored, soft glow
  for (const zone of ZONE_DEFS) {
    const color = ZONE_COLORS[zone.id] ?? 0xffffff;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(zone.radius - 0.22, zone.radius + 0.08, 56),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(zone.x, 0.07, zone.z);
    ring.userData.pulse = hash2(zone.x + 99) * Math.PI * 2;
    markers.add(ring);
    animatables.push(ring);

    // outer soft halo
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(zone.radius + 0.1, zone.radius + 0.55, 48),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
      }),
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(zone.x, 0.05, zone.z);
    markers.add(halo);

    // soft disc fill
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(zone.radius - 0.25, 48),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.12,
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

  return {
    ground,
    markers,
    animatables,
    sun,
    hemi,
    fill,
    rim,
    pinkFill,
    sky,
    sparkles,
  };
}

/** timeOfDay: 0..1 where 0.25 ≈ sunrise, 0.5 noon, 0.75 sunset, 0 night */
export function setWorldTimeOfDay(
  world: WorldHandles,
  t: number,
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
): void {
  // Smooth day curve
  const angle = (t - 0.25) * Math.PI * 2;
  const elev = Math.sin(angle);
  const dayFactor = THREE.MathUtils.clamp(elev * 0.5 + 0.5, 0, 1);
  const nightFactor = 1 - dayFactor;

  const sunDist = 42;
  world.sun.position.set(Math.cos(angle) * sunDist, Math.max(4, elev * 40 + 8), Math.sin(angle) * sunDist * 0.6);
  world.sun.intensity = 0.35 + dayFactor * 1.85;
  world.sun.color.setHSL(0.1 + dayFactor * 0.05, 0.35, 0.85 + dayFactor * 0.1);

  world.hemi.intensity = 0.28 + dayFactor * 0.5;
  world.hemi.color.set(dayFactor > 0.35 ? 0xfff4e8 : 0xa0b8e8);
  world.hemi.groundColor.set(dayFactor > 0.35 ? 0x4a8a48 : 0x1a3040);

  world.fill.intensity = 0.15 + dayFactor * 0.3;
  world.rim.intensity = 0.15 + nightFactor * 0.35;
  world.pinkFill.intensity = 0.25 + nightFactor * 0.55;

  const daySky = new THREE.Color(0x7ec8f0);
  const duskSky = new THREE.Color(0xff9a70);
  const nightSky = new THREE.Color(0x1a1840);
  let bg: THREE.Color;
  if (t > 0.7 && t < 0.85) {
    const u = (t - 0.7) / 0.15;
    bg = duskSky.clone().lerp(nightSky, u);
  } else if (t >= 0.85 || t < 0.2) {
    bg = nightSky;
  } else if (t >= 0.2 && t < 0.32) {
    const u = (t - 0.2) / 0.12;
    bg = nightSky.clone().lerp(daySky, u);
  } else {
    bg = daySky;
  }
  scene.background = bg;
  if (scene.fog instanceof THREE.FogExp2) {
    scene.fog.color.copy(bg);
    scene.fog.density = 0.0085 + nightFactor * 0.004;
  }
  renderer.toneMappingExposure = 0.75 + dayFactor * 0.45;

  // Fireflies brighter at night
  world.sparkles.visible = nightFactor > 0.35;
  world.sparkles.traverse((o) => {
    if (o instanceof THREE.Points) {
      const mat = o.material as THREE.PointsMaterial;
      if (mat) mat.opacity = 0.35 + nightFactor * 0.55;
    }
  });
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
  // soft dirt bed under path
  const bed = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, len + 0.4),
    new THREE.MeshStandardMaterial({
      color: 0xc4a070,
      roughness: 1,
      transparent: true,
      opacity: 0.45,
    }),
  );
  bed.rotation.x = -Math.PI / 2;
  bed.rotation.z = -Math.atan2(dx, dz);
  bed.position.set(midX, 0.018, midZ);
  bed.receiveShadow = true;
  scene.add(bed);

  const path = new THREE.Mesh(
    new THREE.PlaneGeometry(2.05, len),
    new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.92,
      metalness: 0,
      color: 0xf0e0c8,
    }),
  );
  path.rotation.x = -Math.PI / 2;
  path.rotation.z = -Math.atan2(dx, dz);
  path.position.set(midX, 0.03, midZ);
  path.receiveShadow = true;
  scene.add(path);
}

// ─── Fence ──────────────────────────────────────────────

function addFence(scene: THREE.Scene) {
  const count = 40;
  const radius = 31;
  const useModels =
    hasModel('pfPalisade') ||
    hasModel('pfSalvageFence') ||
    hasModel('kFenceSimple') ||
    hasModel('kFenceLow') ||
    hasModel('kFencePlanks');

  if (useModels) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      if (i % 10 === 0) {
        placeFirst(scene, ['kFenceGate', 'pfPalisade'], x, z, {
          scale: 1.15,
          rotY: a + Math.PI / 2,
        });
        continue;
      }
      placeAny(scene, FENCE_KEYS, x, z, { scale: 1.1, rotY: a + Math.PI / 2, randomYaw: false });
    }
    return;
  }

  const wood = makeWoodTexture();
  const postMat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.8 });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xe8c898,
    map: wood,
    roughness: 0.75,
  });

  const posts: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const p = new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius);
    posts.push(p);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.35, 12), postMat);
    post.position.set(p.x, 0.65, p.z);
    post.castShadow = true;
    post.receiveShadow = true;
    scene.add(post);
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

function addStonePathRing(scene: THREE.Scene) {
  const targets: [number, number][] = [
    [-12, -8],
    [12, -8],
    [0, 14],
    [0, -16],
  ];
  for (const [tx, tz] of targets) {
    const steps = 7;
    for (let i = 1; i <= steps; i++) {
      const t = i / (steps + 1);
      const x = tx * t;
      const z = 5 * (1 - t) + tz * t;
      placeAny(scene, PATH_KEYS, x + (hash2(i + tx) - 0.5) * 0.4, z, {
        scale: 0.65,
        y: 0.02,
      });
    }
  }
}

function addCropField(scene: THREE.Scene, cx: number, cz: number, rot: number) {
  const rows = 4;
  const cols = 5;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lx = (c - cols / 2) * 1.15;
      const lz = (r - rows / 2) * 1.25;
      const x = cx + lx * Math.cos(rot) - lz * Math.sin(rot);
      const z = cz + lx * Math.sin(rot) + lz * Math.cos(rot);
      placeFirst(scene, ['pfGrownDirt', 'pfDirtTile', 'kDirtSingle'], x, z, {
        scale: 0.95,
        rotY: rot,
        y: 0.01,
      });
      const crops: ModelKey[] = [
        'pfCropBed',
        'pfPumpkin',
        'pfCarrot',
        'pfCorn',
        'kWheat',
        'kCornC',
        'kCornD',
        'kCropPumpkin',
        'kCropCarrot',
        'kCropMelon',
      ];
      placeAny(scene, crops, x, z, { scale: 0.95 + hash2(r * 10 + c) * 0.2, rotY: rot });
    }
  }
  placeAny(scene, FENCE_KEYS, cx + 3.2, cz, { scale: 1, rotY: rot, randomYaw: false });
  placeAny(scene, FENCE_KEYS, cx - 3.2, cz, { scale: 1, rotY: rot, randomYaw: false });
  placeFirst(scene, ['pfSignA', 'pfSignB', 'pfSandwichSign', 'kSign'], cx, cz - 3.5, {
    scale: 1.1,
    rotY: rot + Math.PI,
  });
}

function addAmbientDressing(scene: THREE.Scene) {
  placeFirst(scene, ['pfFirewood', 'kLogStack'], -15, -5.5, { scale: 1.1, rotY: 0.4 });
  placeFirst(scene, ['pfFallenLog', 'kLog'], -14.2, -6.2, { scale: 1, rotY: 1.2 });
  placeFirst(scene, ['pfMushroom', 'kMushroomRed'], -17, -9.5, { scale: 1.2 });
  placeFirst(scene, ['pfMushroom', 'kMushroomTan'], 15, 10, { scale: 1.1 });
  placeFirst(scene, ['pfFern', 'kStump'], -16, -10, { scale: 1.05 });
  placeModel(scene, 'kCampfire', 6, 6, { scale: 1.15, rotY: 0.5 });
  placeModel(scene, 'kTent', 22, -10, { scale: 1.2, rotY: -0.8 });
  placeAny(scene, ROCK_KEYS, -24, 14, { scale: 1.3, rotY: 0.6 });
  placeAny(scene, ROCK_KEYS, 24, 12, { scale: 1.2 });
  placeFirst(scene, ['pfBirdhouse'], 10, 8, { scale: 1.1, rotY: -0.4 });
  placeFirst(scene, ['pfOuthouse'], -20, 6, { scale: 1.0, rotY: 0.5 });
  placeFirst(scene, ['pfWaterTower', 'pfSilo'], 18, -4, { scale: 0.85, rotY: 0.3 });
  placeFirst(scene, ['pfGreenhouse'], -18, 0, { scale: 1.0, rotY: 0.2 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    placeAny(scene, FLOWER_KEYS, Math.cos(a) * 4.2, 2 + Math.sin(a) * 3.2, { scale: 1.05 });
  }
}

// ─── Vegetation ─────────────────────────────────────────

function addTree(scene: THREE.Scene, x: number, z: number, scale = 1) {
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0xc4a070,
    roughness: 0.88,
    map: makeWoodTexture(),
  });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * scale, 0.28 * scale, 1.6 * scale, 8), trunkMat);
  trunk.position.set(x, 0.8 * scale, z);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  scene.add(trunk);

  const leafMap = makeLeavesTexture();
  const leafTints = [0xffffff, 0xe8ffe8, 0xd0f0d0, 0xf0fff0, 0xe0ffe8];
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
      map: leafMap,
      color: leafTints[i % leafTints.length],
      roughness: 0.72,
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
    map: makeLeavesTexture(),
    color: 0xe8ffe8,
    roughness: 0.78,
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

/** Billboard prop sprite from preloaded art */
function addPropSprite(
  scene: THREE.Scene,
  key: 'propHeart' | 'propWorkshop' | 'propMarket',
  x: number,
  y: number,
  z: number,
  scale: number,
  animatables?: THREE.Object3D[],
  spin = false,
) {
  const tex = getEnvTexture(key);
  if (!tex) return null;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    alphaTest: 0.1,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  sprite.position.set(x, y, z);
  if (spin) {
    sprite.userData.bobHeart = true;
    sprite.userData.baseY = y;
  }
  scene.add(sprite);
  if (animatables && spin) animatables.push(sprite);
  return sprite;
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
  // Prefer cozy Polyfork cabin / oven cluster, then threejsassets barn
  const placed =
    placeFirst(scene, ['pfLogCabin', 'pfDomeDwelling', 'bigRedBarn'], x, z, {
      scale: hasModel('pfLogCabin') ? 1.15 : 0.85,
      rotY: Math.PI,
    }) != null;

  if (placed) {
    placeFirst(scene, ['pfHaystack', 'hayBale'], x + 4.2, z + 1.2, { scale: 1, rotY: 0.3 });
    placeFirst(scene, ['pfHaystack', 'hayBale'], x + 4.8, z + 0.2, { scale: 0.85, rotY: -0.5 });
    placeFirst(scene, ['pfHaystack', 'hayBale'], x + 5.0, z + 1.0, { scale: 0.7, rotY: 0.9 });
    placeFirst(scene, ['pfCargoCrateA', 'pfBevCrate', 'crate'], x - 3.6, z + 1.5, {
      scale: 1.2,
      rotY: 0.2,
    });
    placeFirst(scene, ['pfCargoCrateB', 'crate'], x - 4.1, z + 0.8, { scale: 1, rotY: -0.4 });
    placeFirst(scene, ['pfFirewood', 'kLogStack'], x - 5, z - 1.5, { scale: 1.15, rotY: 0.6 });
    placeFirst(scene, ['pfBreadOven'], x + 3.5, z - 2.2, { scale: 1.05, rotY: -0.4 });
    placeFirst(scene, ['pfBarrelA', 'pfBarrelB', 'foodBarrel'], x - 2.8, z + 2.4, {
      scale: 1.1,
      rotY: 0.5,
    });
    placeAny(scene, FENCE_KEYS, x + 2, z + 4, { scale: 1.1, rotY: 0.1, randomYaw: false });
    placeAny(scene, FENCE_KEYS, x - 2, z + 4, { scale: 1.1, rotY: -0.1, randomYaw: false });
    addPropSprite(scene, 'propWorkshop', x, 3.6, z + 3.0, 1.6);
    return;
  }

  const wood = makeWoodTexture();
  const stucco = makeStuccoTexture('#e8a882');

  const base = new THREE.Mesh(
    new RoundedBoxGeometry(5.2, 2.5, 4.2, 4, 0.22),
    new THREE.MeshStandardMaterial({ map: stucco, roughness: 0.88 }),
  );
  base.position.set(x, 1.25, z);
  base.castShadow = true;
  base.receiveShadow = true;
  scene.add(base);

  const plinth = new THREE.Mesh(
    new RoundedBoxGeometry(5.5, 0.28, 4.5, 3, 0.08),
    new THREE.MeshStandardMaterial({ map: wood, roughness: 0.8 }),
  );
  plinth.position.set(x, 0.12, z);
  plinth.castShadow = true;
  scene.add(plinth);

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(4.1, 1.65, 4, 1),
    new THREE.MeshStandardMaterial({ color: 0xffb090, roughness: 0.62 }),
  );
  roof.position.set(x, 3.35, z);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  scene.add(roof);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xffc0a0, roughness: 0.6 }),
    );
    knob.position.set(x + Math.cos(a) * 2.4, 2.55, z + Math.sin(a) * 2.4);
    scene.add(knob);
  }

  const chimney = new THREE.Mesh(
    new RoundedBoxGeometry(0.55, 1.1, 0.55, 3, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x9a9088, roughness: 0.9 }),
  );
  chimney.position.set(x + 1.5, 3.5, z - 0.9);
  chimney.castShadow = true;
  scene.add(chimney);

  const frame = new THREE.Mesh(
    new RoundedBoxGeometry(1.25, 1.7, 0.14, 3, 0.06),
    new THREE.MeshStandardMaterial({ map: wood }),
  );
  frame.position.set(x, 0.85, z + 2.15);
  scene.add(frame);
  const door = new THREE.Mesh(
    new RoundedBoxGeometry(1.0, 1.5, 0.1, 3, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x6b3f2a, roughness: 0.7 }),
  );
  door.position.set(x, 0.75, z + 2.22);
  scene.add(door);
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.7, roughness: 0.3 }),
  );
  knob.position.set(x + 0.35, 0.75, z + 2.3);
  scene.add(knob);

  addWindow(scene, x - 1.5, 1.5, z + 2.12);
  addWindow(scene, x + 1.5, 1.5, z + 2.12);

  const bench = new THREE.Mesh(
    new RoundedBoxGeometry(1.6, 0.7, 0.7, 3, 0.08),
    new THREE.MeshStandardMaterial({ map: wood }),
  );
  bench.position.set(x + 3.2, 0.35, z + 0.5);
  bench.castShadow = true;
  scene.add(bench);

  if (!addPropSprite(scene, 'propWorkshop', x, 3.0, z + 2.55, 1.5)) {
    const sign = new THREE.Mesh(
      new RoundedBoxGeometry(1.4, 0.7, 0.08, 2, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xfff0e0 }),
    );
    sign.position.set(x, 2.7, z + 2.3);
    scene.add(sign);
  }
}

function addWindow(scene: THREE.Scene, x: number, y: number, z: number) {
  const frame = new THREE.Mesh(
    new RoundedBoxGeometry(0.72, 0.72, 0.1, 3, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xfff8f0 }),
  );
  frame.position.set(x, y, z);
  scene.add(frame);
  const glass = new THREE.Mesh(
    new RoundedBoxGeometry(0.52, 0.52, 0.06, 2, 0.04),
    new THREE.MeshStandardMaterial({
      color: 0xa8e0ff,
      transparent: true,
      opacity: 0.72,
      emissive: 0x88c8ff,
      emissiveIntensity: 0.18,
      roughness: 0.12,
      metalness: 0.15,
    }),
  );
  glass.position.set(x, y, z + 0.03);
  scene.add(glass);
  const barH = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.04, 0.05),
    new THREE.MeshStandardMaterial({ color: 0xfff8f0 }),
  );
  barH.position.set(x, y, z + 0.04);
  scene.add(barH);
  const barV = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.52, 0.05),
    new THREE.MeshStandardMaterial({ color: 0xfff8f0 }),
  );
  barV.position.set(x, y, z + 0.04);
  scene.add(barV);
}

function addPen(scene: THREE.Scene, x: number, z: number, animatables: THREE.Object3D[]) {
  // soft pink heart-shaped-ish floor
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(4.8, 48),
    new THREE.MeshStandardMaterial({
      color: 0xf8e4f0,
      roughness: 0.92,
      map: makeGrassTexture(),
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

  // fence ring for breeding pen
  const hasFence =
    hasModel('pfPalisade') || hasModel('pfSalvageFence') || hasModel('kFenceSimple') || hasModel('kFenceLow');
  if (hasFence) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      if (i === 12) {
        placeFirst(
          scene,
          ['kFenceGate', 'pfPalisade'],
          x + Math.cos(a) * 4.5,
          z + Math.sin(a) * 4.5,
          {
            scale: 1.05,
            rotY: a + Math.PI / 2,
          },
        );
        continue;
      }
      placeAny(scene, FENCE_KEYS, x + Math.cos(a) * 4.5, z + Math.sin(a) * 4.5, {
        scale: 1.05,
        rotY: a + Math.PI / 2,
        randomYaw: false,
      });
    }
    for (let i = 0; i < 12; i++) {
      placeAny(scene, FLOWER_KEYS, x + Math.cos(i) * 2.2, z + Math.sin(i * 1.7) * 2.2, { scale: 1 });
    }
    placeAny(scene, BUSH_KEYS, x + 3.2, z + 2.5, { scale: 0.8 });
    placeAny(scene, BUSH_KEYS, x - 3.2, z + 2.5, { scale: 0.8 });
  } else {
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
      if (i % 4 === 0) {
        const top = new THREE.Mesh(
          new THREE.SphereGeometry(0.12, 8, 6),
          new THREE.MeshStandardMaterial({ color: 0xff6eb4, emissive: 0xff6eb4, emissiveIntensity: 0.25 }),
        );
        top.position.set(x + Math.cos(a) * 4.1, 1.2, z + Math.sin(a) * 4.1);
        scene.add(top);
      }
    }

    for (let i = 0; i < 20; i++) {
      const a0 = (i / 20) * Math.PI * 2;
      const a1 = ((i + 1) / 20) * Math.PI * 2;
      const p0 = new THREE.Vector3(x + Math.cos(a0) * 4.1, 0.7, z + Math.sin(a0) * 4.1);
      const p1 = new THREE.Vector3(x + Math.cos(a1) * 4.1, 0.7, z + Math.sin(a1) * 4.1);
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      const dist = p0.distanceTo(p1);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, dist * 0.95, 8), railMat);
      rail.position.copy(mid);
      rail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
      scene.add(rail);
    }
  }

  // floating heart balloon (Imagine art)
  if (!addPropSprite(scene, 'propHeart', x, 2.6, z, 1.35, animatables, true)) {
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
  }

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
  const placed =
    placeFirst(scene, ['pfMarketStall', 'bazaarStall'], x, z, {
      scale: hasModel('pfMarketStall') ? 1.35 : 1.15,
      rotY: Math.PI,
    }) != null;

  if (placed) {
    placeFirst(scene, ['pfShopAwning', 'pfCorrugatedAwning', 'generalStore'], x + 7.5, z + 1.5, {
      scale: hasModel('generalStore') && !hasModel('pfShopAwning') ? 0.95 : 1.2,
      rotY: -0.35,
    });
    placeFirst(scene, ['pfCargoCrateA', 'crate'], x - 2.8, z + 1.6, { scale: 1.1, rotY: 0.4 });
    placeFirst(scene, ['pfCargoCrateB', 'crate'], x - 2.2, z + 2.1, { scale: 0.95, rotY: -0.2 });
    placeFirst(scene, ['pfBarrelA', 'pfBarrelB', 'foodBarrel'], x + 2.6, z + 1.4, {
      scale: 1.3,
      rotY: 0.3,
    });
    placeFirst(scene, ['pfBarrelB', 'foodBarrel'], x + 3.3, z + 1.1, { scale: 1.1, rotY: -0.5 });
    placeFirst(scene, ['pfHotDogCart', 'pfHandCart'], x - 5.5, z + 0.5, { scale: 1.1, rotY: 0.6 });
    placeFirst(scene, ['pfSandwichSign', 'pfSignA', 'kSign'], x - 4, z + 2, {
      scale: 1.2,
      rotY: 0.4,
    });
    for (let i = 0; i < Math.min(18, MARKET_GOODS.length); i++) {
      const g = MARKET_GOODS[i]!;
      const ox = ((i % 6) - 2.5) * 0.55;
      const oz = Math.floor(i / 6) * 0.45 - 0.2;
      placeModel(scene, g, x + ox, z + oz + 0.3, {
        scale: 1.35,
        y: 0.95,
        rotY: hash2(i, 40) * Math.PI * 2,
      });
    }
    addPropSprite(scene, 'propMarket', x, 3.2, z + 0.4, 2.1, animatables, true);
    return;
  }

  const wood = makeWoodTexture();
  const hasArt = !!getEnvTexture('propMarket');

  // platform
  const platform = new THREE.Mesh(
    new RoundedBoxGeometry(5.5, 0.25, 3.2, 3, 0.06),
    new THREE.MeshStandardMaterial({ map: wood, roughness: 0.85 }),
  );
  platform.position.set(x, 0.12, z);
  platform.receiveShadow = true;
  platform.castShadow = true;
  scene.add(platform);

  const counter = new THREE.Mesh(
    new RoundedBoxGeometry(4.2, 1.0, 1.4, 4, 0.12),
    new THREE.MeshStandardMaterial({ map: wood, color: 0xe8c898 }),
  );
  counter.position.set(x, 0.7, z);
  counter.castShadow = true;
  scene.add(counter);

  // poles
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xf5e6c8, map: wood });
  for (const dx of [-2.0, 2.0]) {
    for (const dz of [-0.9, 0.9]) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.08, hasArt ? 2.6 : 2.3, 8),
        poleMat,
      );
      pole.position.set(x + dx, hasArt ? 1.3 : 1.15, z + dz);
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

  // market awning + coin (Imagine art preferred)
  if (addPropSprite(scene, 'propMarket', x, 2.85, z + 0.15, 2.4, animatables, true)) {
    // done — art covers the awning
  } else {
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
  }
}

function addPond(scene: THREE.Scene, x: number, z: number, animatables: THREE.Object3D[]) {
  const placed =
    placeFirst(scene, ['pfWaterBlob', 'waterPond'], x, z, {
      scale: hasModel('pfWaterBlob') ? 2.4 : 1.55,
      rotY: 0.4,
    }) != null;

  if (placed) {
    for (const [dx, dz] of [
      [4.2, 1.5],
      [-4, -1],
      [3.5, -2.5],
      [-3.2, 2.2],
      [1.5, 4],
      [-2, -3.8],
    ] as const) {
      placeAny(scene, BUSH_KEYS, x + dx, z + dz, { scale: 0.85 + hash2(dx + 50) * 0.3 });
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      placeAny(scene, GRASS_KEYS, x + Math.cos(a) * 4.2, z + Math.sin(a) * 4.2, { scale: 0.9 });
      placeAny(scene, ROCK_KEYS, x + Math.cos(a + 0.3) * 4.6, z + Math.sin(a + 0.3) * 4.6, {
        scale: 0.7,
      });
      if (i % 3 === 0) {
        placeFirst(scene, ['pfCattail', 'pfFern'], x + Math.cos(a) * 3.8, z + Math.sin(a) * 3.8, {
          scale: 1.1,
        });
      }
    }
    placeFirst(scene, ['pfParkBench', 'platformBench'], x + 5.5, z, {
      scale: 1,
      rotY: -Math.PI / 2,
    });
    placeFirst(scene, ['pfWaterButt'], x - 5.2, z + 0.5, { scale: 1.05, rotY: 0.4 });
    placeFirst(scene, ['pfMushroom', 'kMushroomRed'], x - 4.5, z + 1.2, { scale: 1.15 });
    return;
  }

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
      new THREE.DodecahedronGeometry(0.25 + Math.random() * 0.15, 1),
      new THREE.MeshStandardMaterial({ color: 0xb0a898, roughness: 0.9 }),
    );
    rock.position.set(x + Math.cos(a) * 4.0, 0.12, z + Math.sin(a) * 4.0);
    rock.rotation.set(Math.random(), Math.random(), Math.random());
    rock.castShadow = true;
    scene.add(rock);
  }
}

function addYardProps(scene: THREE.Scene) {
  const lamps: [number, number][] = [
    [-4.2, 5.5],
    [4.2, 5.5],
    [-11, -4],
    [11, -4],
    [-4, 12],
    [4, 12],
    [-8, -14],
    [8, -14],
  ];
  for (const [lx, lz] of lamps) {
    placeFirst(scene, ['pfLanternPost', 'pfDockLantern', 'pfBrassLamp', 'platformGasLamp'], lx, lz, {
      scale: 0.95,
    });
    const light = new THREE.PointLight(0xffc878, 0.35, 8, 2);
    light.position.set(lx, 2.4, lz);
    scene.add(light);
  }
  placeFirst(scene, ['pfParkBench', 'platformBench'], 3.8, 0.5, { scale: 1, rotY: -0.6 });
  placeFirst(scene, ['pfParkBench', 'platformBench'], -3.8, 0.5, { scale: 1, rotY: 0.6 });
  placeFirst(scene, ['pfPicnic', 'pfCampPicnic', 'platformBench'], -14, -10.5, {
    scale: 0.95,
    rotY: 0.9,
  });
  placeFirst(scene, ['pfParkBench', 'platformBench'], 14, 12, { scale: 0.95, rotY: -0.4 });
  placeFirst(scene, ['pfHaystack', 'hayBale'], 8, -12, { scale: 1, rotY: 0.5 });
  placeFirst(scene, ['pfHaystack', 'hayBale'], 9, -12.8, { scale: 0.85, rotY: -0.3 });
  placeFirst(scene, ['pfHaystack', 'hayBale'], 8.4, -11.4, { scale: 0.75, rotY: 1.1 });
  placeFirst(scene, ['pfCargoCrateA', 'crate'], -9.5, -10, { scale: 1.1, rotY: 0.2 });
  placeFirst(scene, ['pfBevCrate', 'crate'], -8.8, -10.6, { scale: 0.9, rotY: -0.5 });
  placeFirst(scene, ['pfMeadowTile', 'pfGrassTile', 'grassPasture'], 12, -12.5, {
    scale: 0.6,
    y: 0.01,
  });
  placeFirst(scene, ['pfMeadowTile', 'grassPasture'], -2, -18, {
    scale: 0.55,
    y: 0.01,
    rotY: 0.8,
  });
  placeFirst(scene, ['pfGrassTile', 'countrysideGrass'], 16, 4, {
    scale: 0.45,
    y: 0.01,
    rotY: 1.2,
  });
  placeFirst(scene, ['pfPaperLantern'], 0, 8, { scale: 1.2, y: 2.2 });
}

function addFarmhouse(scene: THREE.Scene, x: number, z: number) {
  const placed =
    placeFirst(scene, ['pfMushroomCottage', 'farmhouse', 'pfLogCabin'], x, z, {
      scale: hasModel('pfMushroomCottage') ? 1.25 : 1.1,
      rotY: Math.PI,
    }) != null;

  if (placed) {
    placeFirst(scene, ['pfLanternPost', 'platformGasLamp'], x + 2.8, z + 2.6, { scale: 0.95 });
    placeFirst(scene, ['pfLanternPost', 'platformGasLamp'], x - 2.8, z + 2.6, { scale: 0.95 });
    placeAny(scene, BUSH_KEYS, x - 3.4, z + 1.8, { scale: 0.95 });
    placeAny(scene, BUSH_KEYS, x + 3.6, z + 1.5, { scale: 0.85 });
    placeAny(scene, FLOWER_KEYS, x - 2.2, z + 2.8, { scale: 1.1 });
    placeAny(scene, FLOWER_KEYS, x + 2.2, z + 2.8, { scale: 1.1 });
    placeAny(scene, FLOWER_KEYS, x, z + 3.2, { scale: 1.15 });
    placeFirst(scene, ['pfPathRound', 'kPathStoneCircle'], x, z + 3.8, { scale: 0.7, y: 0.02 });
    placeFirst(scene, ['pfBirdhouse'], x + 4.2, z - 1.2, { scale: 1.05, rotY: -0.5 });
    placeFirst(scene, ['pfLedgePlanter', 'pfPlanter'], x - 4, z + 0.5, { scale: 1.1, rotY: 0.3 });
    return;
  }

  const stucco = makeStuccoTexture('#fff5e8');
  const wood = makeWoodTexture();

  const body = new THREE.Mesh(
    new RoundedBoxGeometry(4.2, 2.7, 3.6, 5, 0.2),
    new THREE.MeshStandardMaterial({ map: stucco, roughness: 0.88 }),
  );
  body.position.set(x, 1.35, z);
  body.castShadow = true;
  body.receiveShadow = true;
  scene.add(body);

  const porch = new THREE.Mesh(
    new RoundedBoxGeometry(3.2, 0.14, 1.25, 3, 0.05),
    new THREE.MeshStandardMaterial({ color: 0xe8d8c0, map: wood }),
  );
  porch.position.set(x, 2.2, z + 2.2);
  porch.castShadow = true;
  scene.add(porch);

  for (const dx of [-1.2, 1.2]) {
    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.1, 2.1, 12),
      new THREE.MeshStandardMaterial({ map: wood }),
    );
    col.position.set(x + dx, 1.05, z + 2.4);
    col.castShadow = true;
    scene.add(col);
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xe8d0a8 }),
    );
    cap.position.set(x + dx, 2.15, z + 2.4);
    scene.add(cap);
  }

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(3.55, 1.85, 4, 1),
    new THREE.MeshStandardMaterial({ color: 0xe07070, roughness: 0.62 }),
  );
  roof.position.set(x, 3.55, z);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  scene.add(roof);

  const chimney = new THREE.Mesh(
    new RoundedBoxGeometry(0.5, 1.0, 0.5, 3, 0.07),
    new THREE.MeshStandardMaterial({ color: 0xa89080 }),
  );
  chimney.position.set(x - 1.2, 3.8, z - 0.6);
  scene.add(chimney);

  const door = new THREE.Mesh(
    new RoundedBoxGeometry(0.95, 1.5, 0.12, 3, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x6b3f2a, map: wood }),
  );
  door.position.set(x, 0.75, z + 1.85);
  scene.add(door);

  addWindow(scene, x - 1.2, 1.6, z + 1.82);
  addWindow(scene, x + 1.2, 1.6, z + 1.82);

  for (const dx of [-1.2, 1.2]) {
    const box = new THREE.Mesh(
      new RoundedBoxGeometry(0.7, 0.22, 0.28, 2, 0.05),
      new THREE.MeshStandardMaterial({ color: 0xc07040 }),
    );
    box.position.set(x + dx, 1.15, z + 1.95);
    scene.add(box);
    for (let i = 0; i < 3; i++) {
      const bloom = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 10, 8),
        new THREE.MeshStandardMaterial({
          color: i === 1 ? 0xffe066 : 0xff6eb4,
          roughness: 0.55,
        }),
      );
      bloom.position.set(x + dx + (i - 1) * 0.14, 1.35, z + 1.95);
      scene.add(bloom);
    }
  }

  const mat = new THREE.Mesh(
    new RoundedBoxGeometry(1.2, 0.05, 0.6, 2, 0.02),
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
