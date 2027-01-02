import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ZONE_DEFS } from '../data/catalog';
import type { FarmState, GraphicsQuality, WeatherId, WorldObstacle } from '../data/types';
import { getEnvTexture } from './assets';
import { disposeEnvironment } from './env';
import {
  BUSH_KEYS,
  FENCE_KEYS,
  FLOWER_KEYS,
  GRASS_KEYS,
  MARKET_GOODS,
  PATH_KEYS,
  ROCK_KEYS,
  TREE_KEYS,
  computeNormalizedScale,
  getInstancingParts,
  getModelMeta,
  hasModel,
  placeFirst,
  placeModel,
  type ModelKey,
  type PlaceOpts,
} from './models';
import {
  makeGlowSpriteTexture,
  makeGrassTextureWithRepeat,
  makeLeavesTexture,
  makePathAlphaMask,
  makePathTextureWithRepeat,
  makePetalTexture,
  makeSmokeTexture,
  makeSoftDiscAlphaMask,
  makeStuccoTexture,
  makeWoodTexture,
} from './textures';

/** Walkable world radius exported for player & squishy bounds. */
export const WORLD_RADIUS = 29;

/** Deterministic scatter (avoids Math.random thrash on rebuild). */
function hash2(i: number, salt = 0): number {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

const ZONE_COLORS: Record<string, number> = {
  workshop: 0xffb070,
  breeding: 0xff8ec8,
  market: 0xffd700,
  pasture: 0x7ef0c8,
};

// Reusable scratch objects — zero per-frame allocations
const _skyTop = new THREE.Color();
const _skyMid = new THREE.Color();
const _skyHorizon = new THREE.Color();
const _sunColor = new THREE.Color();
const _fogColor = new THREE.Color();
const _sunDir = new THREE.Vector3();
const _hemiDay = new THREE.Color(0xfff4e8);
const _hemiNight = new THREE.Color(0x9cb4e8);
const _groundDay = new THREE.Color(0x4a8a48);
const _groundNight = new THREE.Color(0x1a2c3e);

// Sky palette stops (day / sunset / night)
const _dayTop = new THREE.Color(0x4ca6ec);
const _dayMid = new THREE.Color(0x8fd2f8);
const _dayHorizon = new THREE.Color(0xfff0d8);
const _duskTop = new THREE.Color(0x3a3b7c);
const _duskMid = new THREE.Color(0xc96f8f);
const _duskHorizon = new THREE.Color(0xffb478);
const _nightTop = new THREE.Color(0x0c1028);
const _nightMid = new THREE.Color(0x1a2048);
const _nightHorizon = new THREE.Color(0x2a2f5e);
const _sunDayCol = new THREE.Color(0xfff4d6);
const _sunDuskCol = new THREE.Color(0xff9f5c);
const _sunNightCol = new THREE.Color(0xd8e4ff);
const _fogDay = new THREE.Color(0xcde6f6);
const _fogDusk = new THREE.Color(0xebb8a8);
const _fogNight = new THREE.Color(0x181c38);
const _peakDay = new THREE.Color(0x7fb0d6);
const _peakDusk = new THREE.Color(0xb67b9c);
const _peakNight = new THREE.Color(0x20274c);
const _cloudDay = new THREE.Color(0xffffff);
const _cloudDusk = new THREE.Color(0xffc9a8);
const _cloudNight = new THREE.Color(0x52608a);

const _tmpMat4 = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpPos = new THREE.Vector3();
const _tmpScale = new THREE.Vector3();
const _tmpEuler = new THREE.Euler();

export interface FluffPuff {
  id: number;
  mesh: THREE.Group;
  x: number;
  z: number;
  active: boolean;
  respawnTimer: number;
  phase: number;
}

export interface BeachBallState {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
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
  obstacles: WorldObstacle[];
  zonePickables: THREE.Object3D[];
  fluffPuffs: FluffPuff[];
  fluffGroup: THREE.Group;
  ball: BeachBallState;
  /** Internal handles for smooth quality, upgrades, weather & time-of-day control */
  _worldGroup: THREE.Group;
  _detailGroup: THREE.Group;
  _butterflies: THREE.Group;
  _smokeGroup: THREE.Group;
  _lanternHalos: THREE.Sprite[];
  _lanternBulbs: THREE.Mesh[];
  _lanternPools: THREE.Mesh[];
  _windowGlows: THREE.Mesh[];
  _cloudMats: THREE.MeshStandardMaterial[];
  _peakMat: THREE.MeshStandardMaterial;
  _sunMotes: THREE.Points;
  _birds: THREE.Group;
  _zoneLabels: THREE.Sprite[];
  _pondMat: THREE.ShaderMaterial | null;
  _skyMat: THREE.ShaderMaterial;
  _campfireHalo: THREE.Sprite | null;
  _campfireFlames: THREE.Mesh[];
  _campfireEmbers: THREE.Points | null;
  _workshopLight: THREE.PointLight;
  _marketLight: THREE.PointLight;
  _upgradeGroups: {
    workshopLv2: THREE.Group;
    workshopLv3: THREE.Group;
    penLv2: THREE.Group;
    penLv3: THREE.Group;
    pastureLv2: THREE.Group;
    pastureLv3: THREE.Group;
    capacityGroups: THREE.Group[];
  };
  _weather: WeatherId;
  _petals: THREE.Points;
  _rain: THREE.Points;
  _rainbowArch: THREE.Group;
  _shootingStars: THREE.Mesh[];
  _ownedTextures: THREE.Texture[];
  _quality: GraphicsQuality;
  _disposed: boolean;
  dispose(): void;
};

interface PlacementEntry {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  castShadow: boolean;
  receiveShadow: boolean;
}

/** Collects repeated GLB placements and flushes them as InstancedMesh draw calls. */
class InstancedBatcher {
  private buckets = new Map<ModelKey, PlacementEntry[]>();

  add(key: ModelKey, x: number, z: number, opts: PlaceOpts = {}): boolean {
    const meta = getModelMeta(key);
    if (!meta || meta.instancingParts.length === 0) return false;
    const scale = computeNormalizedScale(key, opts);
    const seat = opts.seatOnGround ?? true;
    const y = (opts.y ?? 0) + (seat ? -meta.minY * scale : 0);
    const rotY = opts.randomYaw ? Math.random() * Math.PI * 2 : (opts.rotY ?? 0);
    let list = this.buckets.get(key);
    if (!list) {
      list = [];
      this.buckets.set(key, list);
    }
    list.push({
      x,
      y,
      z,
      rotY,
      scale,
      castShadow: opts.castShadow ?? true,
      receiveShadow: opts.receiveShadow ?? true,
    });
    return true;
  }

  addAny(
    keys: readonly ModelKey[],
    seed: number,
    x: number,
    z: number,
    opts: PlaceOpts = {},
  ): boolean {
    const avail = keys.filter((k) => {
      const m = getModelMeta(k);
      return m != null && m.instancingParts.length > 0;
    });
    if (!avail.length) return false;
    const idx = Math.floor(hash2(seed, 91) * avail.length) % avail.length;
    const key = avail[idx]!;
    return this.add(key, x, z, {
      rotY: opts.rotY ?? hash2(seed, 97) * Math.PI * 2,
      ...opts,
    });
  }

  flush(parent: THREE.Object3D): void {
    for (const [key, list] of this.buckets) {
      const parts = getInstancingParts(key);
      if (!parts.length || !list.length) continue;
      const anyCast = list.some((p) => p.castShadow);
      const anyReceive = list.some((p) => p.receiveShadow);

      for (const part of parts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        inst.castShadow = anyCast;
        inst.receiveShadow = anyReceive;
        // Mark shared GLB geometry/material so world.dispose() does NOT destroy cached assets
        inst.userData.sharedAsset = true;

        for (let i = 0; i < list.length; i++) {
          const item = list[i]!;
          _tmpPos.set(item.x, item.y, item.z);
          _tmpEuler.set(0, item.rotY, 0);
          _tmpQuat.setFromEuler(_tmpEuler);
          _tmpScale.setScalar(item.scale);
          _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
          _tmpMat4.multiply(part.localMatrix);
          inst.setMatrixAt(i, _tmpMat4);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        parent.add(inst);
      }
    }
    this.buckets.clear();
  }
}

/** Coordinates kept free of random bushes/flowers/grass/rocks. */
function isClearOfLandmarks(x: number, z: number, extraPad = 0): boolean {
  // Spawn & central courtyard
  if (Math.hypot(x, z - 4.6) < 4.4 + extraPad) return false;
  // Mushroom cottage
  if (Math.hypot(x + 8.5, z - 2.4) < 3.6 + extraPad) return false;
  // Workshop cabin + work zone
  if (Math.hypot(x + 12, z + 10.6) < 4.6 + extraPad) return false;
  if (Math.hypot(x + 12, z + 8) < 3.4 + extraPad) return false;
  // Breeding pen floor
  if (Math.hypot(x - 12, z + 8) < 5.0 + extraPad) return false;
  // Market stall + plaza
  if (Math.hypot(x, z - 15.8) < 3.2 + extraPad) return false;
  if (Math.hypot(x, z - 14) < 3.1 + extraPad) return false;
  // Pond
  if (Math.hypot(x / 1.35, z + 17.5) < 4.2 + extraPad) return false;
  // Pasture zone center
  if (Math.hypot(x, z + 9.2) < 2.2 + extraPad) return false;
  // Campfire seating area
  if (Math.hypot(x - 8.2, z - 4.2) < 2.8 + extraPad) return false;
  // Main paths radiating from (0, 4.2)
  if (distToSegment(x, z, 0, 4.2, -12, -8) < 1.55 + extraPad) return false;
  if (distToSegment(x, z, 0, 4.2, 12, -8) < 1.55 + extraPad) return false;
  if (distToSegment(x, z, 0, 4.2, 0, 14) < 1.55 + extraPad) return false;
  if (distToSegment(x, z, 0, 4.2, 0, -13.5) < 1.55 + extraPad) return false;
  return true;
}

function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 0 ? THREE.MathUtils.clamp((wx * vx + wz * vz) / lenSq, 0, 1) : 0;
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

// ─── Sky Shader ─────────────────────────────────────────

function createSkyDome(): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uTopColor: { value: _dayTop.clone() },
      uMidColor: { value: _dayMid.clone() },
      uHorizonColor: { value: _dayHorizon.clone() },
      uSunDir: { value: new THREE.Vector3(0.5, 0.55, 0.25).normalize() },
      uSunColor: { value: _sunDayCol.clone() },
      uNightFactor: { value: 0 },
      uSunsetFactor: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uNightFactor;
      uniform float uSunsetFactor;
      varying vec3 vWorldDir;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, 0.0, 1.0);

        // Smooth 3-stop sky gradient
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.36, h));
        col = mix(col, uTopColor, smoothstep(0.28, 0.92, h));

        // Soft warm horizon bloom near sun
        float sunDot = dot(d, normalize(uSunDir));
        float sunHalo = pow(max(sunDot, 0.0), 8.0) * (0.28 + uSunsetFactor * 0.42);
        float sunDisc = smoothstep(0.9965, 0.9992, sunDot) * (1.0 - uNightFactor * 0.85);
        col += uSunColor * (sunHalo + sunDisc * 1.15);

        // Soft crescent moon opposite the sun at dusk/night
        if (uNightFactor > 0.05) {
          vec3 moonDir = normalize(-uSunDir + vec3(0.0, 0.25, 0.0));
          float moonDot = dot(d, moonDir);
          float moonGlow = pow(max(moonDot, 0.0), 18.0) * 0.32 * uNightFactor;
          float moonDisc = smoothstep(0.9972, 0.9986, moonDot);
          // Carve crescent
          vec3 carveDir = normalize(moonDir + vec3(0.032, 0.022, 0.0));
          float carve = smoothstep(0.9972, 0.9984, dot(d, carveDir));
          float crescent = clamp(moonDisc - carve, 0.0, 1.0) * uNightFactor;
          col += vec3(0.82, 0.89, 1.0) * (moonGlow + crescent * 0.95);

          // Procedural twinkling stars above horizon
          if (h > 0.08) {
            vec3 cell = floor(d * 180.0);
            float n = hash31(cell);
            if (n > 0.992) {
              float twinkle = 0.55 + 0.45 * sin(uTime * (2.0 + n * 4.0) + n * 97.0);
              float fade = smoothstep(0.08, 0.28, h);
              float b = smoothstep(0.992, 0.999, n) * twinkle * fade * uNightFactor;
              col += mix(vec3(1.0, 0.96, 0.88), vec3(0.82, 0.92, 1.0), fract(n * 19.0)) * b * 1.25;
            }
          }
        }

        // Below horizon gently matches horizon haze
        col = mix(uHorizonColor * 0.92, col, smoothstep(-0.08, 0.02, d.y));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(115, 48, 32), material);
  mesh.renderOrder = -10;
  return { mesh, material };
}

// ─── Pond Water Shader ──────────────────────────────────

function createPondShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uShallowColor: { value: new THREE.Color(0x7be6e0) },
      uDeepColor: { value: new THREE.Color(0x2d8bc9) },
      uSparkleColor: { value: new THREE.Color(0xffffff) },
      uNightFactor: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uSparkleColor;
      uniform float uNightFactor;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float dist = length(p);
        float edgeAlpha = 1.0 - smoothstep(0.76, 1.0, dist);
        if (edgeAlpha <= 0.005) discard;

        // Concentric + drifting cozy water ripples
        float r1 = sin(dist * 22.0 - uTime * 1.9);
        float r2 = sin(vWorldPos.x * 2.4 + uTime * 1.1) * cos(vWorldPos.z * 2.6 - uTime * 0.9);
        float caustic = pow(max(0.0, 0.5 + 0.25 * r1 + 0.25 * r2), 3.0);

        // Shallow turquoise rim to deeper sapphire center
        float depth = smoothstep(0.95, 0.15, dist);
        vec3 base = mix(uShallowColor, uDeepColor, depth);

        // Soft shoreline foam line
        float foam = smoothstep(0.72, 0.84, dist) * (1.0 - smoothstep(0.84, 0.96, dist));
        foam *= 0.45 + 0.35 * sin(dist * 28.0 - uTime * 2.4 + vWorldPos.x * 2.0);

        vec3 col = base + uSparkleColor * caustic * (0.18 + (1.0 - uNightFactor) * 0.14);
        col = mix(col, vec3(0.92, 0.99, 1.0), foam * 0.55);

        // Gentle specular glint
        float glint = smoothstep(0.93, 0.995, sin(vWorldPos.x * 4.5 + uTime * 1.4) * sin(vWorldPos.z * 4.2 - uTime * 1.7));
        col += uSparkleColor * glint * 0.45 * (1.0 - uNightFactor * 0.55);

        // Soft moonlit dim at night
        col *= mix(1.0, 0.52, uNightFactor);

        float alpha = edgeAlpha * mix(0.66, 0.88, depth);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

// ─── Build World ────────────────────────────────────────

export function buildWorld(scene: THREE.Scene): WorldHandles {
  const animatables: THREE.Object3D[] = [];
  const obstacles: WorldObstacle[] = [];
  const zonePickables: THREE.Object3D[] = [];
  const lanternHalos: THREE.Sprite[] = [];
  const lanternBulbs: THREE.Mesh[] = [];
  const lanternPools: THREE.Mesh[] = [];
  const windowGlows: THREE.Mesh[] = [];
  const cloudMats: THREE.MeshStandardMaterial[] = [];
  const zoneLabels: THREE.Sprite[] = [];
  const ownedTextures: THREE.Texture[] = [];

  const worldGroup = new THREE.Group();
  worldGroup.name = 'worldRoot';
  scene.add(worldGroup);

  const detailGroup = new THREE.Group();
  detailGroup.name = 'worldDetail';
  worldGroup.add(detailGroup);

  const batcher = new InstancedBatcher();
  const detailBatcher = new InstancedBatcher();

  // ── Sky dome shader ───────────────────────────────────
  const { mesh: sky, material: skyMat } = createSkyDome();
  worldGroup.add(sky);
  scene.background = new THREE.Color(0x88ccf6);
  scene.fog = new THREE.FogExp2(0xcde6f6, 0.0072);

  // ── Lights — cozy golden hour, only 3 PointLights ─────
  const hemi = new THREE.HemisphereLight(0xfff4e8, 0x4a8a48, 0.72);
  worldGroup.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff0d8, 2.0);
  sun.position.set(28, 38, 16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 100;
  sun.shadow.camera.left = -44;
  sun.shadow.camera.right = 44;
  sun.shadow.camera.top = 44;
  sun.shadow.camera.bottom = -44;
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2.5;
  worldGroup.add(sun);
  worldGroup.add(sun.target);

  const fill = new THREE.DirectionalLight(0xa8c8ff, 0.42);
  fill.position.set(-22, 14, -14);
  worldGroup.add(fill);

  const rim = new THREE.DirectionalLight(0xffb8d8, 0.36);
  rim.position.set(0, 8, -24);
  worldGroup.add(rim);

  // Budgeted 3 warm hero PointLights
  const pinkFill = new THREE.PointLight(0xffc2d8, 0.55, 36, 2);
  pinkFill.position.set(0, 5.2, 1.5);
  worldGroup.add(pinkFill);

  const workshopLight = new THREE.PointLight(0xffb26b, 0.65, 18, 2);
  workshopLight.position.set(-12, 3.4, -7.8);
  worldGroup.add(workshopLight);

  const marketLight = new THREE.PointLight(0xffd278, 0.6, 16, 2);
  marketLight.position.set(0, 3.6, 14.0);
  worldGroup.add(marketLight);

  // ── Vertex-Colored Sculpted Meadow Terrain (flat inside yard, gently rolling outside) ──
  const groundTex = makeGrassTextureWithRepeat(18, 18);
  ownedTextures.push(groundTex);
  const groundGeo = new THREE.PlaneGeometry(128, 128, 76, 76);
  groundGeo.rotateX(-Math.PI / 2);
  const gPos = groundGeo.getAttribute('position') as THREE.BufferAttribute;
  const gColors = new Float32Array(gPos.count * 3);
  const cSunlit = new THREE.Color(0xf2ffc8);
  const cMeadow = new THREE.Color(0xdcf5b8);
  const cClover = new THREE.Color(0xbce8a2);
  const cForest = new THREE.Color(0x88c97c);
  const cTemp = new THREE.Color();

  for (let i = 0; i < gPos.count; i++) {
    const gx = gPos.getX(i);
    const gz = gPos.getZ(i);
    const r = Math.hypot(gx, gz);
    const angle = Math.atan2(gz, gx);

    // Keep playable yard (r <= 30.2) dead flat for flush buildings/shadows; sculpt soft rolling valley outside
    if (r > 30.5) {
      const t = THREE.MathUtils.clamp((r - 30.5) / 26, 0, 1);
      const smooth = t * t * (3 - 2 * t);
      const waves =
        0.55 +
        0.3 * Math.sin(angle * 3.0 + 0.6) +
        0.22 * Math.cos(angle * 5.0 - 0.9) +
        0.15 * Math.sin(gx * 0.08) * Math.cos(gz * 0.08);
      gPos.setY(i, smooth * (2.6 + waves * 2.8));
    }

    // Dappled organic meadow variation (eliminates flat grass tiling monotony!)
    const n1 = Math.sin(gx * 0.16 + 0.5) * Math.cos(gz * 0.15 - 0.4) * 0.5 + 0.5;
    const n2 = Math.sin((gx + gz) * 0.11) * 0.5 + 0.5;
    const courtyardWarm = Math.exp(-((gx * gx + (gz - 4.2) * (gz - 4.2)) / 95));
    const pastureWarm = Math.exp(-((gx * gx + (gz + 9.2) * (gz + 9.2)) / 80));

    cTemp.copy(cMeadow).lerp(cClover, n1 * 0.55);
    cTemp.lerp(cSunlit, Math.min(1, (courtyardWarm + pastureWarm) * 0.65 + n2 * 0.18));
    if (r > 24) {
      cTemp.lerp(cForest, THREE.MathUtils.clamp((r - 24) / 24, 0, 0.85));
    }
    gColors[i * 3] = cTemp.r;
    gColors[i * 3 + 1] = cTemp.g;
    gColors[i * 3 + 2] = cTemp.b;
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(gColors, 3));
  groundGeo.computeVertexNormals();

  const ground = new THREE.Mesh(
    groundGeo,
    new THREE.MeshStandardMaterial({
      map: groundTex,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0,
    }),
  );
  ground.position.y = 0;
  ground.receiveShadow = true;
  worldGroup.add(ground);

  // ── 3-Layer Atmospheric Storybook Horizon Hills & Distant Peaks ──
  const nearHillMat = new THREE.MeshStandardMaterial({ color: 0x67ba59, roughness: 0.94 });
  const midHillMat = new THREE.MeshStandardMaterial({ color: 0x4ea25d, roughness: 0.97 });
  const peakMat = new THREE.MeshStandardMaterial({ color: _peakDay.clone(), roughness: 1 });
  const hillGeo = new THREE.SphereGeometry(1, 20, 14);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.14;
    const isMid = i % 2 === 1;
    const r = (isMid ? 64 : 52) + hash2(i, 1) * 7;
    const rx = (isMid ? 23 : 16) + hash2(i, 2) * 9;
    const ry = (isMid ? 10.5 : 6.4) + hash2(i, 3) * 3.8;
    const rz = (isMid ? 15 : 11) + hash2(i, 4) * 5;
    const hill = new THREE.Mesh(hillGeo, isMid ? midHillMat : nearHillMat);
    hill.position.set(Math.cos(a) * r, -1.2, Math.sin(a) * r);
    hill.rotation.y = -a + Math.PI * 0.5;
    hill.scale.set(rx, ry, rz);
    hill.receiveShadow = true;
    worldGroup.add(hill);
  }
  // Soft misty distant mountain peaks on the far horizon
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.25;
    const r = 82 + hash2(i, 5) * 10;
    const peak = new THREE.Mesh(
      new THREE.ConeGeometry(16 + hash2(i, 6) * 10, 22 + hash2(i, 7) * 12, 7),
      peakMat,
    );
    peak.position.set(Math.cos(a) * r, 5.5, Math.sin(a) * r);
    peak.rotation.y = hash2(i, 8) * Math.PI;
    peak.scale.set(1.35, 1, 0.9);
    worldGroup.add(peak);
  }

  // ── Spinning Storybook Windmill on the Northeast Hillside ──
  addHillsideWindmill(worldGroup, 26, -42, animatables, windowGlows);

  // ── Paths radiating from central spawn courtyard (0, 4.2) ──
  addPath(worldGroup, ownedTextures, 0, 4.2, -12, -8);
  addPath(worldGroup, ownedTextures, 0, 4.2, 12, -8);
  addPath(worldGroup, ownedTextures, 0, 4.2, 0, 14);
  addPath(worldGroup, ownedTextures, 0, 4.2, 0, -13.2);
  addStonePathStepping(batcher);

  // Central courtyard grass/plaza disc with feathered alpha edge
  const yardTex = makeGrassTextureWithRepeat(2.6, 2.6);
  ownedTextures.push(yardTex);
  const yard = new THREE.Mesh(
    new THREE.CircleGeometry(5.9, 56),
    new THREE.MeshStandardMaterial({
      map: yardTex,
      alphaMap: makeSoftDiscAlphaMask(),
      transparent: true,
      color: 0xe6ffba,
      roughness: 0.9,
      depthWrite: false,
    }),
  );
  yard.rotation.x = -Math.PI / 2;
  yard.position.set(0, 0.018, 4.2);
  yard.receiveShadow = true;
  worldGroup.add(yard);

  // Stone border around central courtyard
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const x = Math.cos(a) * 5.45;
    const z = 4.2 + Math.sin(a) * 5.45;
    // Leave openings for the 4 paths
    if (
      distToSegment(x, z, 0, 4.2, -12, -8) < 1.2 ||
      distToSegment(x, z, 0, 4.2, 12, -8) < 1.2 ||
      distToSegment(x, z, 0, 4.2, 0, 14) < 1.2 ||
      distToSegment(x, z, 0, 4.2, 0, -13.2) < 1.2
    ) {
      continue;
    }
    batcher.addAny(PATH_KEYS, 500 + i, x, z, {
      targetWidth: 0.9 + hash2(i, 3) * 0.25,
      rotY: a,
      y: 0.022,
      castShadow: false,
      receiveShadow: true,
    });
  }
  batcher.add('pfPathRound', 0, 4.2, {
    targetWidth: 2.3,
    y: 0.036,
    castShadow: false,
    receiveShadow: true,
  });

  // ── Perimeter fence (normalized height, r = 30.4) ────
  addPerimeterFence(worldGroup, batcher);

  // ── Forest ring (lush Polyfork canopy + signature Cherry Blossoms!) ─
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2 + (hash2(i, 4) - 0.5) * 0.12;
    const r = 32.2 + hash2(i, 5) * 8.2 + (i % 3) * 1.4;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const targetH = 5.2 + hash2(i, 6) * 2.8;
    const pickKey: ModelKey | null = i % 6 === 0 && hasModel('pfCherryBlossom') ? 'pfCherryBlossom' : null;
    if (pickKey) {
      batcher.add(pickKey, x, z, {
        targetHeight: targetH,
        rotY: hash2(i, 97) * Math.PI * 2,
        castShadow: true,
        receiveShadow: true,
      });
    } else if (
      !batcher.addAny(TREE_KEYS, 100 + i, x, z, {
        targetHeight: targetH,
        castShadow: true,
        receiveShadow: true,
      })
    ) {
      addFallbackTree(worldGroup, x, z, targetH / 3.8);
    }
  }
  // Framing midground grove accents (including signature pink Cherry Blossoms framing the pond!)
  const accents: [number, number, number, ModelKey?][] = [
    [-19, -15, 6.2, 'pfCherryBlossom'],
    [18, -16, 5.8, 'pfCherryBlossom'],
    [-21, 9, 5.8, 'pfMaple'],
    [20, 10, 5.6, 'pfFruitTree'],
    [-12, 22, 5.8, 'pfOak'],
    [12, -24, 5.6, 'pfBirch'],
    [-22, -11, 6.2, 'pfBroadOak'],
    [22, -4, 5.4, 'pfMaple'],
    [-10, -24, 5.8, 'pfCherryBlossom'],
    [16, 18, 5.8, 'pfOak'],
  ];
  for (let i = 0; i < accents.length; i++) {
    const [x, z, h, preferred] = accents[i]!;
    const ok =
      (preferred &&
        batcher.add(preferred, x, z, {
          targetHeight: h,
          rotY: hash2(i, 45) * Math.PI * 2,
          castShadow: true,
          receiveShadow: true,
        })) ||
      batcher.addAny(TREE_KEYS, 200 + i, x, z, {
        targetHeight: h,
        castShadow: true,
        receiveShadow: true,
      });
    if (!ok) {
      addFallbackTree(worldGroup, x, z, h / 3.8);
    }
    obstacles.push({ kind: 'circle', x, z, r: 0.7 });
  }

  // ── Bushes (normalized height 0.75–1.35m, instanced!) ─
  for (let i = 0; i < 42; i++) {
    const a = hash2(i, 7) * Math.PI * 2;
    const r = 9.5 + hash2(i, 8) * 19.5;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!isClearOfLandmarks(x, z, 0.4)) continue;
    const targetH = 0.78 + hash2(i, 9) * 0.52;
    if (
      !batcher.addAny(BUSH_KEYS, 300 + i, x, z, {
        targetHeight: targetH,
        castShadow: true,
        receiveShadow: true,
      })
    ) {
      addFallbackBush(worldGroup, x, z, targetH);
    }
  }

  // ── Natural wildflowers (NO shadows, NO boxy planters!) ─
  for (let i = 0; i < 120; i++) {
    const a = hash2(i, 10) * Math.PI * 2;
    const r = 3.2 + hash2(i, 11) * 24.8;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!isClearOfLandmarks(x, z, -0.35)) continue;
    const targetH = 0.34 + hash2(i, 12) * 0.22;
    if (
      !detailBatcher.addAny(FLOWER_KEYS, 400 + i, x, z, {
        targetHeight: targetH,
        castShadow: false,
        receiveShadow: false,
      })
    ) {
      addFallbackFlower(detailGroup, x, z, i);
    }
  }

  // ── Grass tufts (NO shadows, detail group for low-quality toggle!) ─
  for (let i = 0; i < 130; i++) {
    const a = hash2(i, 13) * Math.PI * 2;
    const r = 4.0 + hash2(i, 14) * 24.5;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!isClearOfLandmarks(x, z, -0.2)) continue;
    const targetH = 0.3 + hash2(i, 15) * 0.24;
    if (
      !detailBatcher.addAny(GRASS_KEYS, 600 + i, x, z, {
        targetHeight: targetH,
        castShadow: false,
        receiveShadow: false,
      })
    ) {
      addFallbackGrassTuft(detailGroup, x, z, i);
    }
  }

  // ── Rocks along outer perimeter ───────────────────────
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + 0.1;
    const r = 28.6 + hash2(i, 16) * 2.2;
    batcher.addAny(ROCK_KEYS, 700 + i, Math.cos(a) * r, Math.sin(a) * r, {
      targetHeight: 0.65 + hash2(i, 17) * 0.7,
      castShadow: false,
      receiveShadow: true,
    });
  }

  // ── Tidy crop fields (spaced kDirtSingle rows!) ───────
  addCropField(batcher, -19.5, -17.5, 0.32);
  addCropField(batcher, 18.5, -18.5, -0.42);
  addCropField(batcher, 20.5, 6.5, 1.05);

  // ── Floating cozy clouds (sunset-tinted, drift gently across sky!) ─
  for (let i = 0; i < 12; i++) {
    const { group: cloud, mat } = makeCloudMesh(i);
    cloudMats.push(mat);
    const baseY = 17.5 + hash2(i, 21) * 9.5;
    cloud.position.set(
      (hash2(i, 20) - 0.5) * 90,
      baseY,
      (hash2(i, 22) - 0.5) * 86,
    );
    cloud.userData.drift = 0.08 + hash2(i, 23) * 0.16;
    cloud.userData.baseX = cloud.position.x;
    cloud.userData.baseY = baseY;
    cloud.userData.phase = hash2(i, 24) * Math.PI * 2;
    worldGroup.add(cloud);
    animatables.push(cloud);
  }

  // ── Zone Markers & Invisible Click Pickables ──────────
  const markers = new THREE.Group();
  markers.name = 'zoneMarkers';
  worldGroup.add(markers);

  for (const zone of ZONE_DEFS) {
    const color = ZONE_COLORS[zone.id] ?? 0xffffff;

    // soft disc fill (y = 0.048)
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(zone.radius - 0.25, 48),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.11,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(zone.x, 0.048, zone.z);
    markers.add(disc);

    // outer soft halo (y = 0.058)
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(zone.radius + 0.08, zone.radius + 0.52, 48),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.13,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(zone.x, 0.058, zone.z);
    markers.add(halo);

    // main pulsing ring (y = 0.072 — hash BOTH x and z!)
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(zone.radius - 0.2, zone.radius + 0.08, 56),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(zone.x, 0.072, zone.z);
    ring.userData.pulse = hash2(zone.x * 3.1 + zone.z * 7.3 + 41) * Math.PI * 2;
    markers.add(ring);
    animatables.push(ring);

    const label = makeWorldLabel(zone.label, color);
    label.position.set(zone.x, zone.id === 'pasture' ? 2.4 : 4.2, zone.z);
    label.userData.zoneAction = zone.action;
    ownedTextures.push(label.material.map as THREE.Texture);
    markers.add(label);
    zonePickables.push(label);
    zoneLabels.push(label);

    // Floor zone pickable proxy disc
    const floorHit = new THREE.Mesh(
      new THREE.CylinderGeometry(zone.radius, zone.radius, 0.35, 24),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    floorHit.position.set(zone.x, 0.18, zone.z);
    floorHit.userData.zoneAction = zone.action;
    markers.add(floorHit);
    zonePickables.push(floorHit);
  }

  // ── Buildings, Pond & Landmarks ───────────────────────
  const smokeGroup = new THREE.Group();
  smokeGroup.name = 'chimneySmoke';
  detailGroup.add(smokeGroup);
  const smokeTex = makeSmokeTexture();

  const glowTex = makeGlowSpriteTexture();

  addWorkshop(worldGroup, -12, -10.6, obstacles, zonePickables, smokeGroup, smokeTex, animatables, windowGlows);
  addPen(worldGroup, ownedTextures, 12, -8, animatables, obstacles, zonePickables, batcher);
  addMarket(worldGroup, 0, 15.8, obstacles, zonePickables, batcher);
  const pondMat = addPond(worldGroup, 0, -17.5, animatables, obstacles, batcher, glowTex);
  addFarmhouse(worldGroup, -8.5, 2.4, obstacles, smokeGroup, smokeTex, animatables, batcher, windowGlows);
  const {
    halo: campfireHalo,
    flames: campfireFlames,
    embers: campfireEmbers,
  } = addYardProps(
    worldGroup,
    glowTex,
    lanternHalos,
    lanternBulbs,
    lanternPools,
    obstacles,
    animatables,
    batcher,
  );
  addCourtyardSignpost(worldGroup, -3.15, 0.45, obstacles);
  addPastureDecorations(worldGroup, 0, -9.2, animatables);
  addFairyLightGarlands(worldGroup, glowTex, lanternBulbs, lanternHalos);
  addAmbientDressing(worldGroup, obstacles, batcher);

  // ── Visually evolving upgrade decorations ─────────────
  const upgradeGroups = buildUpgradeDecorations(worldGroup, glowTex, animatables);

  // ── Interactive Meadow Fluff Puffs (walk over or tap to pop!) ──
  const { fluffGroup, fluffPuffs } = buildFluffPuffs(worldGroup, glowTex);

  // ── Bouncy Courtyard Beach Ball Toy ───────────────────
  const ball = buildBeachBall(worldGroup);

  // Flush all instanced scenery batches (massive draw-call reduction!)
  batcher.flush(worldGroup);
  detailBatcher.flush(detailGroup);

  // ── Cozy living particles: 3D fluttering butterflies, sun-motes, soaring birds & glow fireflies ─
  const butterflies = makeButterflyField();
  detailGroup.add(butterflies);
  animatables.push(butterflies);

  const sunMotes = makeSunMotes(glowTex);
  detailGroup.add(sunMotes);
  animatables.push(sunMotes);

  const birds = makeSoaringBirds();
  worldGroup.add(birds);
  animatables.push(birds);

  const sparkles = makeSparkleField(glowTex);
  worldGroup.add(sparkles);
  animatables.push(sparkles);

  // ── Cozy Weather Effects (Petals, Rainbow Arch + Drizzle, Shooting Stars) ──
  const petals = makePetalField();
  petals.visible = false;
  worldGroup.add(petals);
  animatables.push(petals);

  const rain = makeRainField();
  rain.visible = false;
  worldGroup.add(rain);
  animatables.push(rain);

  const rainbowArch = makeRainbowArch();
  rainbowArch.visible = false;
  worldGroup.add(rainbowArch);

  const shootingStars = makeShootingStars(worldGroup);

  const handles: WorldHandles = {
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
    obstacles,
    zonePickables,
    fluffPuffs,
    fluffGroup,
    ball,
    _worldGroup: worldGroup,
    _detailGroup: detailGroup,
    _butterflies: butterflies,
    _smokeGroup: smokeGroup,
    _lanternHalos: lanternHalos,
    _lanternBulbs: lanternBulbs,
    _lanternPools: lanternPools,
    _windowGlows: windowGlows,
    _cloudMats: cloudMats,
    _peakMat: peakMat,
    _sunMotes: sunMotes,
    _birds: birds,
    _zoneLabels: zoneLabels,
    _pondMat: pondMat,
    _skyMat: skyMat,
    _campfireHalo: campfireHalo,
    _campfireFlames: campfireFlames,
    _campfireEmbers: campfireEmbers,
    _workshopLight: workshopLight,
    _marketLight: marketLight,
    _upgradeGroups: upgradeGroups,
    _weather: 'sunny',
    _petals: petals,
    _rain: rain,
    _rainbowArch: rainbowArch,
    _shootingStars: shootingStars,
    _ownedTextures: ownedTextures,
    _quality: 'high',
    _disposed: false,
    dispose() {
      if (this._disposed) return;
      this._disposed = true;
      disposeWorldResources(this, scene);
    },
  };

  return handles;
}

/** Toggle 3D upgrade decorations to reflect farm progression! */
export function syncWorldUpgrades(world: WorldHandles, farm: FarmState): void {
  const g = world._upgradeGroups;
  g.workshopLv2.visible = farm.workshopLevel >= 2;
  g.workshopLv3.visible = farm.workshopLevel >= 3;
  g.penLv2.visible = farm.penLevel >= 2;
  g.penLv3.visible = farm.penLevel >= 3;
  g.pastureLv2.visible = farm.pastureLevel >= 2;
  g.pastureLv3.visible = farm.pastureLevel >= 3;
  const extraSteps = Math.max(0, Math.floor((farm.maxSquishies - 8) / 2));
  for (let i = 0; i < g.capacityGroups.length; i++) {
    g.capacityGroups[i]!.visible = i < extraSteps;
  }
}

/** Set daily cozy weather visual effect. */
export function setWorldWeather(world: WorldHandles, weather: WeatherId): void {
  world._weather = weather;
  world._petals.visible = weather === 'petals';
  world._rain.visible = weather === 'rainbow';
  world._rainbowArch.visible = weather === 'rainbow';
  for (const s of world._shootingStars) {
    s.visible = weather === 'starfall';
  }
}

/** Pop an interactive meadow fluff puff; it will regrow smoothly. */
export function collectFluffPuff(world: WorldHandles, id: number): FluffPuff | null {
  const puff = world.fluffPuffs.find((p) => p.id === id);
  if (!puff || !puff.active) return null;
  puff.active = false;
  puff.mesh.visible = false;
  puff.respawnTimer = 14 + Math.random() * 10;
  return puff;
}

/** Toggle extra shadows, particles, and fine ground clutter for 'low' vs 'high'. */
export function setWorldQuality(world: WorldHandles, quality: GraphicsQuality): void {
  world._quality = quality;
  const high = quality === 'high';
  world.sun.castShadow = high;
  world._detailGroup.visible = high;
  world._smokeGroup.visible = high;
  world._butterflies.visible = high && world._butterflies.userData.dayVisible !== false;
  for (const halo of world._lanternHalos) {
    halo.visible = high;
  }
}

/** timeOfDay: 0..1 where 0.25 ≈ sunrise, 0.5 noon, 0.75 sunset, 0 night */
export function setWorldTimeOfDay(
  world: WorldHandles,
  t: number,
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
): void {
  const angle = (t - 0.25) * Math.PI * 2;
  const elev = Math.sin(angle);
  const dayFactor = THREE.MathUtils.clamp(elev * 0.5 + 0.5, 0, 1);
  const nightFactor = 1 - dayFactor;
  // Smooth golden-hour bell curve centered on horizon crossing (elev ≈ 0)
  const sunsetFactor = Math.pow(Math.max(0, 1 - Math.abs(elev) * 2.6), 2);

  const sunDist = 44;
  const sx = Math.cos(angle) * sunDist;
  const sy = Math.max(4, elev * 38 + 10);
  const sz = Math.sin(angle) * sunDist * 0.55;
  world.sun.position.set(sx, sy, sz);
  world.sun.intensity = 0.28 + dayFactor * 1.9;
  world.sun.color.copy(_sunDayCol).lerp(_sunDuskCol, sunsetFactor * 0.85).lerp(_sunNightCol, nightFactor * 0.7);

  world.hemi.intensity = 0.26 + dayFactor * 0.52;
  world.hemi.color.copy(_hemiNight).lerp(_hemiDay, THREE.MathUtils.smoothstep(dayFactor, 0.2, 0.7));
  world.hemi.groundColor.copy(_groundNight).lerp(_groundDay, THREE.MathUtils.smoothstep(dayFactor, 0.2, 0.7));

  world.fill.intensity = 0.14 + dayFactor * 0.3;
  world.rim.intensity = 0.14 + nightFactor * 0.36;

  // Dynamic hero warm lights (stronger at dusk/night)
  const glowBoost = 0.22 + (nightFactor * 0.85 + sunsetFactor * 0.45);
  world.pinkFill.intensity = 0.22 + nightFactor * 0.48;
  world._workshopLight.intensity = 0.25 + glowBoost * 1.05;
  world._marketLight.intensity = 0.22 + glowBoost * 0.95;

  // Dynamic IBL intensity so props don't glow unnaturally at night
  scene.environmentIntensity = 0.14 + dayFactor * 0.4;

  // Smooth sky shader colors (zero allocations!)
  _skyTop.copy(_nightTop).lerp(_dayTop, THREE.MathUtils.smoothstep(dayFactor, 0.12, 0.75)).lerp(_duskTop, sunsetFactor * 0.7);
  _skyMid.copy(_nightMid).lerp(_dayMid, THREE.MathUtils.smoothstep(dayFactor, 0.1, 0.72)).lerp(_duskMid, sunsetFactor * 0.75);
  _skyHorizon.copy(_nightHorizon).lerp(_dayHorizon, THREE.MathUtils.smoothstep(dayFactor, 0.1, 0.68)).lerp(_duskHorizon, sunsetFactor * 0.85);
  _sunColor.copy(_sunDayCol).lerp(_sunDuskCol, sunsetFactor).lerp(_sunNightCol, nightFactor * 0.65);

  _sunDir.set(Math.cos(angle), elev, Math.sin(angle) * 0.55).normalize();

  const u = world._skyMat.uniforms;
  u.uTopColor.value.copy(_skyTop);
  u.uMidColor.value.copy(_skyMid);
  u.uHorizonColor.value.copy(_skyHorizon);
  u.uSunDir.value.copy(_sunDir);
  u.uSunColor.value.copy(_sunColor);
  u.uNightFactor.value = nightFactor;
  u.uSunsetFactor.value = sunsetFactor;

  if (world._pondMat) {
    world._pondMat.uniforms.uNightFactor.value = nightFactor;
  }

  // Smooth fog + background matching horizon
  _fogColor.copy(_fogNight).lerp(_fogDay, THREE.MathUtils.smoothstep(dayFactor, 0.12, 0.7)).lerp(_fogDusk, sunsetFactor * 0.82);
  if (scene.background instanceof THREE.Color) {
    scene.background.copy(_fogColor);
  } else {
    scene.background = _fogColor.clone();
  }
  if (scene.fog instanceof THREE.FogExp2) {
    scene.fog.color.copy(_fogColor);
    scene.fog.density = 0.0072 + nightFactor * 0.0042 + sunsetFactor * 0.0014;
  }

  renderer.toneMappingExposure = 0.82 + dayFactor * 0.36;

  // Lamp post emissive bulbs + warm additive halo sprites + ground pools + cozy cabin windows
  const lampPower = THREE.MathUtils.clamp(nightFactor * 1.15 + sunsetFactor * 0.75, 0.08, 1.0);
  for (const bulb of world._lanternBulbs) {
    const mat = bulb.material as THREE.MeshBasicMaterial;
    mat.opacity = 0.35 + lampPower * 0.65;
  }
  for (const halo of world._lanternHalos) {
    halo.material.opacity = 0.08 + lampPower * 0.62;
  }
  for (const pool of world._lanternPools) {
    const mat = pool.material as THREE.MeshBasicMaterial;
    mat.opacity = 0.05 + lampPower * 0.34;
  }
  for (const wg of world._windowGlows) {
    const mat = wg.material as THREE.MeshBasicMaterial;
    mat.opacity = 0.1 + lampPower * 0.78;
  }

  // Distant horizon peaks & clouds tint smoothly with sunset and moonlight
  world._peakMat.color
    .copy(_peakNight)
    .lerp(_peakDay, THREE.MathUtils.smoothstep(dayFactor, 0.12, 0.7))
    .lerp(_peakDusk, sunsetFactor * 0.8);
  for (const cm of world._cloudMats) {
    cm.color
      .copy(_cloudNight)
      .lerp(_cloudDay, THREE.MathUtils.smoothstep(dayFactor, 0.15, 0.72))
      .lerp(_cloudDusk, sunsetFactor * 0.75);
  }

  // Day butterflies, sun-motes & soaring birds vs night fireflies
  const dayButterflies = dayFactor > 0.38;
  world._butterflies.userData.dayVisible = dayButterflies;
  world._butterflies.visible = world._quality === 'high' && dayButterflies;
  world._birds.visible = dayFactor > 0.3;
  world._sunMotes.visible = world._quality === 'high' && dayFactor > 0.42;
  const smMat = world._sunMotes.material as THREE.PointsMaterial;
  smMat.opacity = THREE.MathUtils.clamp((dayFactor - 0.42) * 1.1, 0, 0.46);

  const starfallBoost = world._weather === 'starfall';
  world.sparkles.visible = nightFactor > 0.32 || starfallBoost;
  const spMat = (world.sparkles as THREE.Points).material as THREE.PointsMaterial;
  spMat.opacity = starfallBoost
    ? Math.max(0.55, THREE.MathUtils.clamp((nightFactor - 0.1) * 1.5, 0, 0.96))
    : THREE.MathUtils.clamp((nightFactor - 0.32) * 1.5, 0, 0.92);
}

/** Update world animations. Supports WorldHandles (preferred) or legacy animatables array. */
export function updateWorld(
  worldOrAnimatables: WorldHandles | THREE.Object3D[],
  time: number,
  dt = 0.016,
  camera?: THREE.Camera,
): void {
  const isHandles = !Array.isArray(worldOrAnimatables);
  const animatables = isHandles ? worldOrAnimatables.animatables : worldOrAnimatables;

  if (isHandles) {
    worldOrAnimatables._skyMat.uniforms.uTime.value = time;
    if (worldOrAnimatables._pondMat) {
      worldOrAnimatables._pondMat.uniforms.uTime.value = time;
    }
    if (worldOrAnimatables._campfireHalo) {
      const flicker = 0.9 + Math.sin(time * 9.5) * 0.07 + Math.sin(time * 17.3) * 0.05;
      const s = 1.85 * flicker;
      worldOrAnimatables._campfireHalo.scale.set(s, s, 1);
      worldOrAnimatables._campfireHalo.material.opacity = 0.48 * flicker;
    }
    // Animated stylized campfire flames & rising glowing embers
    for (let i = 0; i < worldOrAnimatables._campfireFlames.length; i++) {
      const fl = worldOrAnimatables._campfireFlames[i]!;
      const ph = i * 2.1;
      const sy = 0.85 + Math.sin(time * 11 + ph) * 0.22 + Math.cos(time * 19 + ph) * 0.08;
      fl.scale.set(1 + Math.sin(time * 9 + ph) * 0.08, sy, 1 + Math.cos(time * 8 + ph) * 0.08);
      fl.rotation.y = time * 1.8 + ph;
    }
    if (worldOrAnimatables._campfireEmbers) {
      const pos = worldOrAnimatables._campfireEmbers.geometry.getAttribute(
        'position',
      ) as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const cyc = (time * 0.55 + i / pos.count) % 1;
        const a = time * 2.2 + i * 1.9;
        pos.setXYZ(
          i,
          8.2 + Math.cos(a) * (0.14 + cyc * 0.32),
          0.42 + cyc * 2.1,
          4.2 + Math.sin(a) * (0.14 + cyc * 0.32),
        );
      }
      pos.needsUpdate = true;
    }
    // Distance-fade floating zone labels (hide if right in front of camera OR very far)
    if (camera) {
      for (const lbl of worldOrAnimatables._zoneLabels) {
        const d = camera.position.distanceTo(lbl.position);
        const nearFade = THREE.MathUtils.clamp((d - 4.2) / 3.0, 0, 1);
        const farFade = THREE.MathUtils.clamp(1 - (d - 16) / 14, 0, 1);
        const alpha = nearFade * farFade * 0.94;
        lbl.material.opacity = alpha;
        lbl.visible = alpha > 0.04;
      }
    }
    // Update interactive meadow fluff puffs (bobbing + gentle respawn)
    for (const puff of worldOrAnimatables.fluffPuffs) {
      if (!puff.active) {
        puff.respawnTimer -= dt;
        if (puff.respawnTimer <= 0) {
          puff.active = true;
          puff.mesh.visible = true;
          puff.mesh.scale.setScalar(0.05);
        }
      } else {
        const curScale = puff.mesh.scale.x;
        if (curScale < 1) {
          const next = Math.min(1, curScale + dt * 3.2);
          puff.mesh.scale.setScalar(next);
        }
        puff.mesh.position.y = 0.36 + Math.sin(time * 2.5 + puff.phase) * 0.09;
        puff.mesh.rotation.y = time * 0.9 + puff.phase;
      }
    }
    // Update shooting stars during starfall weather
    if (worldOrAnimatables._weather === 'starfall') {
      for (let i = 0; i < worldOrAnimatables._shootingStars.length; i++) {
        const st = worldOrAnimatables._shootingStars[i]!;
        const period = 4.5 + i * 1.7;
        const t = ((time + i * 2.1) % period) / 1.1;
        if (t < 1) {
          st.visible = true;
          const startX = -38 + i * 18;
          const startZ = -42 - (i % 2) * 14;
          st.position.set(startX + t * 34, 34 - t * 14, startZ + t * 8);
          const mat = st.material as THREE.MeshBasicMaterial;
          mat.opacity = Math.sin(t * Math.PI) * 0.9;
        } else {
          st.visible = false;
        }
      }
    }
  }

  for (const obj of animatables) {
    if (obj.userData.drift != null) {
      const drift = obj.userData.drift as number;
      const baseX = obj.userData.baseX as number;
      const baseY = obj.userData.baseY as number;
      const phase = (obj.userData.phase as number) ?? 0;
      obj.position.x = baseX + Math.sin(time * drift + phase) * 5.5;
      obj.position.y = baseY + Math.sin(time * 0.45 + phase) * 0.35;
    } else if (obj.userData.pulse != null) {
      const mat = (obj as THREE.Mesh).material as THREE.MeshBasicMaterial;
      if (mat?.opacity != null) {
        mat.opacity = 0.42 + Math.sin(time * 2.1 + (obj.userData.pulse as number)) * 0.2;
      }
    } else if (obj.userData.spin) {
      obj.rotation.y += dt * 1.4;
    } else if (obj.userData.bobHeart) {
      obj.position.y = (obj.userData.baseY as number) + Math.sin(time * 2.2) * 0.14;
    } else if (obj.userData.bobLily) {
      obj.position.y =
        (obj.userData.baseY as number) +
        Math.sin(time * 1.6 + (obj.userData.phase as number)) * 0.018;
      obj.rotation.y += dt * 0.06;
    } else if (obj.userData.smokePuff) {
      const phase = obj.userData.phase as number;
      const speed = obj.userData.speed as number;
      const cycle = (time * speed + phase) % 1;
      const bx = obj.userData.baseX as number;
      const by = obj.userData.baseY as number;
      const bz = obj.userData.baseZ as number;
      obj.position.set(
        bx + cycle * 0.9 + Math.sin(time * 0.8 + phase * 6.28) * 0.18,
        by + cycle * 2.9,
        bz + Math.cos(time * 0.65 + phase * 6.28) * 0.15,
      );
      const scale = 0.38 + cycle * 0.95;
      obj.scale.set(scale, scale, 1);
      const mat = (obj as THREE.Sprite).material;
      mat.opacity = Math.sin(cycle * Math.PI) * 0.48;
    } else if (obj.userData.sparkleField) {
      if (!obj.visible) continue;
      obj.rotation.y = time * 0.05;
      const positions = (obj as THREE.Points).geometry.getAttribute(
        'position',
      ) as THREE.BufferAttribute;
      for (let i = 0; i < positions.count; i++) {
        positions.setY(i, 1.1 + Math.sin(time * 1.5 + i * 1.1) * 0.4 + (i % 5) * 0.22);
      }
      positions.needsUpdate = true;
    } else if (obj.userData.butterflyField) {
      if (!obj.visible) continue;
      for (const bf of obj.children) {
        const ox = bf.userData.ox as number;
        const oy = bf.userData.oy as number;
        const oz = bf.userData.oz as number;
        const ph = bf.userData.ph as number;
        const nx = ox + Math.sin(time * 0.9 + ph) * 2.1;
        const ny = oy + Math.sin(time * 2.6 + ph * 1.3) * 0.38;
        const nz = oz + Math.cos(time * 0.78 + ph * 0.9) * 2.1;
        const dx = nx - bf.position.x;
        const dz = nz - bf.position.z;
        bf.position.set(nx, ny, nz);
        if (Math.hypot(dx, dz) > 0.0005) {
          bf.rotation.y = Math.atan2(dx, dz);
        }
        const flap = Math.sin(time * 14 + ph * 3) * 0.72;
        const wingL = bf.userData.wingL as THREE.Object3D | undefined;
        const wingR = bf.userData.wingR as THREE.Object3D | undefined;
        if (wingL) wingL.rotation.z = 0.25 + flap;
        if (wingR) wingR.rotation.z = -0.25 - flap;
      }
    } else if (obj.userData.petalField) {
      if (!obj.visible) continue;
      const positions = (obj as THREE.Points).geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < positions.count; i++) {
        let x = positions.getX(i) + Math.sin(time * 0.9 + i) * dt * 0.8 + dt * 0.45;
        let y = positions.getY(i) - dt * (0.9 + (i % 4) * 0.22);
        let z = positions.getZ(i) + Math.cos(time * 0.7 + i * 1.3) * dt * 0.6;
        if (y < 0.1) {
          y = 12 + (i % 7) * 1.5;
          x = ((hash2(i, 301) - 0.5) * 44);
          z = ((hash2(i, 302) - 0.5) * 44);
        }
        positions.setXYZ(i, x, y, z);
      }
      positions.needsUpdate = true;
    } else if (obj.userData.rainField) {
      if (!obj.visible) continue;
      const positions = (obj as THREE.Points).geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < positions.count; i++) {
        let y = positions.getY(i) - dt * 11.5;
        if (y < 0.1) y = 18 + (i % 5) * 1.6;
        positions.setY(i, y);
      }
      positions.needsUpdate = true;
    } else if (obj.userData.orbitCrystal) {
      obj.rotation.y = time * 0.8;
      obj.position.y = (obj.userData.baseY as number) + Math.sin(time * 2.2) * 0.16;
    } else if (obj.userData.spinZ) {
      obj.rotation.z -= dt * (obj.userData.spinSpeed as number);
    } else if (obj.userData.duckSwim) {
      const cx = obj.userData.cx as number;
      const cz = obj.userData.cz as number;
      const rx = obj.userData.rx as number;
      const rz = obj.userData.rz as number;
      const spd = obj.userData.spd as number;
      const ph = obj.userData.ph as number;
      const a = time * spd + ph;
      const nx = cx + Math.sin(a) * rx;
      const nz = cz + Math.sin(a * 2) * rz;
      const dx = nx - obj.position.x;
      const dz = nz - obj.position.z;
      obj.position.set(nx, 0.08 + Math.sin(time * 3.2 + ph) * 0.015, nz);
      if (Math.hypot(dx, dz) > 0.0005) {
        obj.rotation.y = Math.atan2(dx, dz);
      }
      const wake = obj.userData.wake as THREE.Mesh | undefined;
      if (wake) {
        const wCycle = (time * 0.9 + ph) % 1;
        wake.scale.setScalar(0.6 + wCycle * 1.6);
        (wake.material as THREE.MeshBasicMaterial).opacity = (1 - wCycle) * 0.45;
      }
    } else if (obj.userData.koiSwim) {
      const cx = obj.userData.cx as number;
      const cz = obj.userData.cz as number;
      const rx = obj.userData.rx as number;
      const rz = obj.userData.rz as number;
      const spd = obj.userData.spd as number;
      const ph = obj.userData.ph as number;
      const a = -time * spd + ph;
      const nx = cx + Math.cos(a) * rx;
      const nz = cz + Math.sin(a) * rz;
      const dx = nx - obj.position.x;
      const dz = nz - obj.position.z;
      obj.position.set(nx, 0.035, nz);
      if (Math.hypot(dx, dz) > 0.0005) {
        obj.rotation.y = Math.atan2(dx, dz);
      }
    } else if (obj.userData.dragonfly) {
      const cx = obj.userData.cx as number;
      const cz = obj.userData.cz as number;
      const ph = obj.userData.ph as number;
      const nx = cx + Math.sin(time * 1.35 + ph) * 2.4;
      const ny = 0.65 + Math.sin(time * 3.8 + ph) * 0.16;
      const nz = cz + Math.cos(time * 1.85 + ph) * 1.7;
      const dx = nx - obj.position.x;
      const dz = nz - obj.position.z;
      obj.position.set(nx, ny, nz);
      if (Math.hypot(dx, dz) > 0.0005) {
        obj.rotation.y = Math.atan2(dx, dz);
      }
    } else if (obj.userData.splashDrops) {
      const pos = (obj as THREE.Points).geometry.getAttribute('position') as THREE.BufferAttribute;
      const sx = obj.userData.sx as number;
      const sz = obj.userData.sz as number;
      for (let i = 0; i < pos.count; i++) {
        const cyc = (time * 1.45 + i / pos.count) % 1;
        const spread = ((i % 5) - 2) * 0.07;
        pos.setXYZ(
          i,
          sx + spread * (0.4 + cyc),
          0.95 - cyc * cyc * 0.88,
          sz + cyc * 0.72,
        );
      }
      pos.needsUpdate = true;
    } else if (obj.userData.sunMotes) {
      if (!obj.visible) continue;
      const pos = (obj as THREE.Points).geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) + Math.sin(time * 0.4 + i) * dt * 0.12;
        let y = pos.getY(i) + Math.sin(time * 0.7 + i * 1.3) * dt * 0.15;
        if (y < 0.6) y = 3.2;
        if (y > 4.4) y = 0.8;
        pos.setXY(i, x, y);
      }
      pos.needsUpdate = true;
    } else if (obj.userData.soaringBirds) {
      if (!obj.visible) continue;
      for (const bird of obj.children) {
        const rad = bird.userData.rad as number;
        const spd = bird.userData.spd as number;
        const ph = bird.userData.ph as number;
        const baseY = bird.userData.baseY as number;
        const a = time * spd + ph;
        const nx = Math.cos(a) * rad;
        const nz = -12 + Math.sin(a) * (rad * 0.72);
        const dx = nx - bird.position.x;
        const dz = nz - bird.position.z;
        bird.position.set(nx, baseY + Math.sin(time * 1.1 + ph) * 1.1, nz);
        if (Math.hypot(dx, dz) > 0.001) {
          bird.rotation.y = Math.atan2(dx, dz);
        }
        const flap = Math.sin(time * 7.5 + ph * 2) * 0.48;
        const wL = bird.userData.wL as THREE.Object3D | undefined;
        const wR = bird.userData.wR as THREE.Object3D | undefined;
        if (wL) wL.rotation.z = 0.15 + flap;
        if (wR) wR.rotation.z = -0.15 - flap;
      }
    }
  }
}

function disposeWorldResources(world: WorldHandles, scene: THREE.Scene): void {
  const geoSet = new Set<THREE.BufferGeometry>();
  const matSet = new Set<THREE.Material>();
  const texSet = new Set<THREE.Texture>(world._ownedTextures);

  world._worldGroup.traverse((obj) => {
    const isSharedAsset = obj.userData.sharedAsset === true;
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
      if (!isSharedAsset && obj.geometry) {
        geoSet.add(obj.geometry);
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!isSharedAsset && m) {
          matSet.add(m);
        }
      }
    } else if (obj instanceof THREE.Sprite) {
      matSet.add(obj.material);
    }
  });

  scene.remove(world._worldGroup);
  for (const g of geoSet) g.dispose();
  for (const m of matSet) {
    const std = m as THREE.MeshStandardMaterial;
    if (std.map && !std.map.userData.shared) {
      texSet.add(std.map);
    }
    m.dispose();
  }
  for (const t of texSet) {
    if (!t.userData.shared) t.dispose();
  }

  disposeEnvironment(scene);
  world.animatables.length = 0;
  world.obstacles.length = 0;
  world.zonePickables.length = 0;
  world._lanternHalos.length = 0;
  world._lanternBulbs.length = 0;
  world._lanternPools.length = 0;
  world._windowGlows.length = 0;
  world._cloudMats.length = 0;
  world._ownedTextures.length = 0;
}

// ─── Paths ──────────────────────────────────────────────

function addPath(
  parent: THREE.Object3D,
  ownedTextures: THREE.Texture[],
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
  const yaw = -Math.atan2(dx, dz);

  const pathAlpha = makePathAlphaMask();

  // soft feathered dirt bed (y = 0.014 — clearly below yard 0.018 and path 0.032)
  const bed = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, len + 1.2),
    new THREE.MeshStandardMaterial({
      color: 0xc8a472,
      roughness: 1,
      transparent: true,
      opacity: 0.45,
      alphaMap: pathAlpha,
      depthWrite: false,
    }),
  );
  bed.rotation.x = -Math.PI / 2;
  bed.rotation.z = yaw;
  bed.position.set(midX, 0.014, midZ);
  bed.receiveShadow = true;
  parent.add(bed);

  const pathTex = makePathTextureWithRepeat(1, Math.max(1, len / 3.2));
  ownedTextures.push(pathTex);
  const path = new THREE.Mesh(
    new THREE.PlaneGeometry(2.15, len + 0.6),
    new THREE.MeshStandardMaterial({
      map: pathTex,
      alphaMap: pathAlpha,
      transparent: true,
      roughness: 0.92,
      metalness: 0,
      color: 0xf4e4cc,
      depthWrite: false,
    }),
  );
  path.rotation.x = -Math.PI / 2;
  path.rotation.z = yaw;
  path.position.set(midX, 0.032, midZ);
  path.receiveShadow = true;
  parent.add(path);
}

function addStonePathStepping(batcher: InstancedBatcher) {
  const targets: [number, number][] = [
    [-12, -8],
    [12, -8],
    [0, 14],
    [0, -13.2],
  ];
  for (let tIdx = 0; tIdx < targets.length; tIdx++) {
    const [tx, tz] = targets[tIdx]!;
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      const f = i / (steps + 1);
      const x = tx * f + (hash2(i * 7 + tIdx * 13) - 0.5) * 0.35;
      const z = 4.2 * (1 - f) + tz * f;
      batcher.addAny(PATH_KEYS, 800 + tIdx * 20 + i, x, z, {
        targetWidth: 0.72 + hash2(i + tIdx * 3) * 0.2,
        y: 0.036,
        castShadow: false,
        receiveShadow: true,
      });
    }
  }
}

// ─── Perimeter Fence ────────────────────────────────────

function addPerimeterFence(parent: THREE.Object3D, batcher: InstancedBatcher) {
  const count = 44;
  const radius = 30.6;
  const useModels = FENCE_KEYS.some(hasModel);

  if (useModels) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      if (i % 11 === 0 && hasModel('kFenceGate')) {
        batcher.add('kFenceGate', x, z, {
          targetHeight: 1.32,
          rotY: a + Math.PI / 2,
          castShadow: true,
          receiveShadow: true,
        });
        continue;
      }
      batcher.addAny(FENCE_KEYS, 900 + i, x, z, {
        targetHeight: 1.26,
        rotY: a + Math.PI / 2,
        castShadow: true,
        receiveShadow: true,
      });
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
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.35, 10), postMat);
    post.position.set(p.x, 0.65, p.z);
    post.castShadow = true;
    post.receiveShadow = true;
    parent.add(post);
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
      parent.add(rail);
    }
  }
}

// ─── Crop Fields (tidy spaced kDirtSingle beds!) ────────

function addCropField(batcher: InstancedBatcher, cx: number, cz: number, rot: number) {
  const rows = 4;
  const cols = 4;
  const spacing = 1.35;
  const cropKeys: readonly ModelKey[] = [
    'pfCropBed',
    'pfPumpkin',
    'pfCarrot',
    'pfCorn',
    'kWheat',
    'kCornC',
    'kCropPumpkin',
    'kCropCarrot',
    'kCropMelon',
  ];
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lx = (c - (cols - 1) / 2) * spacing;
      const lz = (r - (rows - 1) / 2) * spacing;
      const x = cx + lx * cos - lz * sin;
      const z = cz + lx * sin + lz * cos;

      if (!batcher.add('kDirtSingle', x, z, {
        targetWidth: 1.15,
        rotY: rot,
        y: 0.008,
        castShadow: false,
        receiveShadow: true,
      })) {
        batcher.add('pfDirtTile', x, z, {
          targetWidth: 1.15,
          rotY: rot,
          y: 0.008,
          castShadow: false,
          receiveShadow: true,
        });
      }
      batcher.addAny(cropKeys, 1100 + r * 17 + c * 31 + Math.round(cx), x, z, {
        targetHeight: 0.65 + hash2(r * 10 + c) * 0.35,
        rotY: rot,
        y: 0.06,
        castShadow: false,
        receiveShadow: true,
      });
    }
  }
  batcher.add('kSign', cx, cz - 3.3, {
    targetHeight: 1.25,
    rotY: rot + Math.PI,
    castShadow: true,
  });
}

// ─── Chimney Smoke ──────────────────────────────────────

function addChimneySmoke(
  smokeGroup: THREE.Group,
  smokeTex: THREE.CanvasTexture,
  x: number,
  y: number,
  z: number,
  animatables: THREE.Object3D[],
) {
  const count = 5;
  for (let i = 0; i < count; i++) {
    const mat = new THREE.SpriteMaterial({
      map: smokeTex,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    });
    const puff = new THREE.Sprite(mat);
    puff.userData.smokePuff = true;
    puff.userData.baseX = x;
    puff.userData.baseY = y;
    puff.userData.baseZ = z;
    puff.userData.phase = i / count;
    puff.userData.speed = 0.22;
    puff.position.set(x, y, z);
    smokeGroup.add(puff);
    animatables.push(puff);
  }
}

// ─── Buildings ──────────────────────────────────────────

function addPropSprite(
  parent: THREE.Object3D,
  key: 'propHeart' | 'propWorkshop' | 'propMarket',
  x: number,
  y: number,
  z: number,
  scale: number,
  animatables?: THREE.Object3D[],
  bob = false,
): THREE.Sprite | null {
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
  if (bob) {
    sprite.userData.bobHeart = true;
    sprite.userData.baseY = y;
    animatables?.push(sprite);
  }
  parent.add(sprite);
  return sprite;
}

function addZoneBoxProxy(
  parent: THREE.Object3D,
  zonePickables: THREE.Object3D[],
  action: 'workshop' | 'breeding' | 'market' | 'collect',
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  const proxy = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  proxy.position.set(x, y, z);
  proxy.userData.zoneAction = action;
  parent.add(proxy);
  zonePickables.push(proxy);
}

function addWorkshop(
  parent: THREE.Object3D,
  x: number,
  z: number,
  obstacles: WorldObstacle[],
  zonePickables: THREE.Object3D[],
  smokeGroup: THREE.Group,
  smokeTex: THREE.CanvasTexture,
  animatables: THREE.Object3D[],
  windowGlows: THREE.Mesh[],
) {
  const placed =
    placeFirst(parent, ['pfLogCabin'], x, z, {
      targetHeight: 5.2,
      rotY: 0.35,
      castShadow: true,
      receiveShadow: true,
    }) != null;

  // Obstacle matching cabin footprint (leaves workshop front zone (-12, -8) walkable!)
  obstacles.push({ kind: 'box', x, z: z - 0.3, hw: 2.9, hd: 2.5 });
  addZoneBoxProxy(parent, zonePickables, 'workshop', x, 2.6, z, 5.8, 5.2, 5.0);
  addChimneySmoke(smokeGroup, smokeTex, x + 1.4, 5.1, z - 0.5, animatables);

  // Warm cabin window glow that illuminates gently at dusk/night
  const winGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.85),
    new THREE.MeshBasicMaterial({
      color: 0xffd278,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  winGlow.position.set(x + 0.9, 1.85, z + 1.75);
  winGlow.rotation.y = 0.35;
  parent.add(winGlow);
  windowGlows.push(winGlow);

  if (placed) {
    placeFirst(parent, ['pfBreadOven'], x + 4.0, z + 0.6, { targetHeight: 1.85, rotY: -0.45 });
    obstacles.push({ kind: 'circle', x: x + 4.0, z: z + 0.6, r: 1.1 });

    placeFirst(parent, ['pfHaystack'], x + 4.6, z - 1.6, { targetHeight: 1.5, rotY: 0.3 });
    placeFirst(parent, ['pfHaystack'], x + 5.3, z - 0.6, { targetHeight: 1.15, rotY: -0.5 });
    placeFirst(parent, ['pfCargoCrateA', 'pfBevCrate'], x - 3.9, z + 1.2, { targetHeight: 1.1, rotY: 0.25 });
    placeFirst(parent, ['pfCargoCrateB'], x - 4.4, z + 0.4, { targetHeight: 0.85, rotY: -0.4 });
    placeFirst(parent, ['pfFirewood', 'kLogStack'], x - 4.8, z - 1.8, { targetHeight: 0.95, rotY: 0.6 });
    placeFirst(parent, ['pfBarrelA', 'pfBarrelB'], x - 3.0, z + 2.2, { targetHeight: 1.0, rotY: 0.5 });
    placeFirst(parent, ['pfFlowerPlanterA'], x + 2.0, z + 2.8, { targetHeight: 0.5, rotY: 0.35 });
    addPropSprite(parent, 'propWorkshop', x + 0.3, 5.65, z + 1.8, 1.55);
    return;
  }

  // Procedural fallback cottage
  const stucco = makeStuccoTexture('#e8a882');
  const base = new THREE.Mesh(
    new RoundedBoxGeometry(5.0, 2.5, 4.0, 4, 0.22),
    new THREE.MeshStandardMaterial({ map: stucco, roughness: 0.88 }),
  );
  base.position.set(x, 1.25, z);
  base.castShadow = true;
  base.receiveShadow = true;
  parent.add(base);

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(3.9, 1.7, 4, 1),
    new THREE.MeshStandardMaterial({ color: 0xffb090, roughness: 0.62 }),
  );
  roof.position.set(x, 3.35, z);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  parent.add(roof);

  addWindow(parent, x - 1.3, 1.4, z + 2.02);
  addWindow(parent, x + 1.3, 1.4, z + 2.02);
  addPropSprite(parent, 'propWorkshop', x, 4.4, z + 1.5, 1.45);
}

function addWindow(parent: THREE.Object3D, x: number, y: number, z: number) {
  const frame = new THREE.Mesh(
    new RoundedBoxGeometry(0.72, 0.72, 0.1, 3, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xfff8f0 }),
  );
  frame.position.set(x, y, z);
  parent.add(frame);
  const glass = new THREE.Mesh(
    new RoundedBoxGeometry(0.52, 0.52, 0.06, 2, 0.04),
    new THREE.MeshStandardMaterial({
      color: 0xa8e0ff,
      transparent: true,
      opacity: 0.78,
      emissive: 0xffd290,
      emissiveIntensity: 0.22,
      roughness: 0.15,
    }),
  );
  glass.position.set(x, y, z + 0.03);
  parent.add(glass);
}

function addPen(
  parent: THREE.Object3D,
  ownedTextures: THREE.Texture[],
  x: number,
  z: number,
  animatables: THREE.Object3D[],
  obstacles: WorldObstacle[],
  zonePickables: THREE.Object3D[],
  batcher: InstancedBatcher,
) {
  // Tailored grass texture repeat for pen floor (y = 0.022)
  const penGrassTex = makeGrassTextureWithRepeat(2.2, 2.2);
  ownedTextures.push(penGrassTex);
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(4.85, 48),
    new THREE.MeshStandardMaterial({
      color: 0xfbe6f2,
      roughness: 0.92,
      map: penGrassTex,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(x, 0.022, z);
  floor.receiveShadow = true;
  parent.add(floor);

  // inner clover patch (clearly separated at y = 0.038!)
  const soft = new THREE.Mesh(
    new THREE.CircleGeometry(3.0, 32),
    new THREE.MeshStandardMaterial({ color: 0xd9f2a4, roughness: 1 }),
  );
  soft.rotation.x = -Math.PI / 2;
  soft.position.set(x, 0.038, z);
  soft.receiveShadow = true;
  parent.add(soft);

  // Fence ring with generous OPEN SOUTH-WEST doorway facing spawn (0, 4.2)!
  // Direction from pen (12, -8) to spawn (0, 4.2) is (-12, +12.2) -> angle ≈ 2.34 rad
  const fenceR = 4.65;
  const segCount = 16;
  const doorwayAngle = Math.atan2(4.2 - z, 0 - x); // ≈ 2.35 rad
  const hasFence = FENCE_KEYS.some(hasModel);

  for (let i = 0; i < segCount; i++) {
    const a = (i / segCount) * Math.PI * 2;
    let diff = Math.abs(a - doorwayAngle);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    // Wide open doorway (~3.8m gap)
    if (diff < 0.45) continue;

    const fx = x + Math.cos(a) * fenceR;
    const fz = z + Math.sin(a) * fenceR;
    if (hasFence) {
      batcher.addAny(FENCE_KEYS, 1300 + i, fx, fz, {
        targetHeight: 1.08,
        rotY: a + Math.PI / 2,
        castShadow: true,
        receiveShadow: true,
      });
    } else {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.09, 1.05, 8),
        new THREE.MeshStandardMaterial({ color: 0xffd0e8, roughness: 0.6 }),
      );
      post.position.set(fx, 0.52, fz);
      post.castShadow = true;
      parent.add(post);
    }
    // Accurate segmented circle obstacle along fenced arc only (doorway stays open!)
    obstacles.push({ kind: 'circle', x: fx, z: fz, r: 0.65 });
  }

  // Soft pillows inside pen
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.5;
    const pillow = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 12, 10),
      new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0xffc0e0 : 0xc8b0ff,
        roughness: 0.9,
      }),
    );
    pillow.scale.y = 0.38;
    pillow.position.set(x + Math.cos(a) * 1.9, 0.14, z + Math.sin(a) * 1.9);
    pillow.castShadow = true;
    parent.add(pillow);
  }

  // Natural flowers around inner edge (no shadows)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.2;
    batcher.addAny(FLOWER_KEYS, 1350 + i, x + Math.cos(a) * 3.55, z + Math.sin(a) * 3.55, {
      targetHeight: 0.42,
      castShadow: false,
      receiveShadow: false,
    });
  }

  // Floating bobbing heart sprite above breeding pen (also clickable!)
  const heart = addPropSprite(parent, 'propHeart', x, 2.75, z, 1.4, animatables, true);
  if (heart) {
    heart.userData.zoneAction = 'breeding';
    zonePickables.push(heart);
  } else {
    const hg = new THREE.Group();
    const hm = new THREE.MeshStandardMaterial({
      color: 0xff5aa8,
      emissive: 0xff6eb4,
      emissiveIntensity: 0.38,
      roughness: 0.4,
    });
    const h1 = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), hm);
    const h2 = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), hm);
    const h3 = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.5, 4), hm);
    h1.position.set(-0.18, 0.1, 0);
    h2.position.set(0.18, 0.1, 0);
    h3.rotation.x = Math.PI;
    h3.position.set(0, -0.2, 0);
    hg.add(h1, h2, h3);
    hg.position.set(x, 2.55, z);
    hg.userData.bobHeart = true;
    hg.userData.baseY = 2.55;
    parent.add(hg);
    animatables.push(hg);
  }
}

function addMarket(
  parent: THREE.Object3D,
  x: number,
  z: number,
  obstacles: WorldObstacle[],
  zonePickables: THREE.Object3D[],
  batcher: InstancedBatcher,
) {
  const stallScale = 1.65;
  const placed =
    placeModel(parent, 'pfMarketStall', x, z, {
      scale: stallScale,
      rotY: Math.PI,
      castShadow: true,
      receiveShadow: true,
    }) != null;

  // Obstacle neatly covers the stall behind the walkable yellow market ring (0, 14)
  obstacles.push({ kind: 'box', x, z: z + 0.15, hw: 2.0, hd: 1.1 });
  addZoneBoxProxy(parent, zonePickables, 'market', x, 1.8, z, 4.2, 3.6, 2.4);

  // Warm stone plaza disc & stacked pastel gift boxes tied with ribbons!
  const plaza = new THREE.Mesh(
    new THREE.CircleGeometry(4.4, 40),
    new THREE.MeshStandardMaterial({
      color: 0xe8d8be,
      alphaMap: makeSoftDiscAlphaMask(),
      transparent: true,
      roughness: 0.92,
      depthWrite: false,
    }),
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(x, 0.024, z - 0.6);
  plaza.receiveShadow = true;
  parent.add(plaza);

  const giftSpecs: readonly [number, number, number, number, number, number][] = [
    [x + 2.25, 0.28, z - 1.1, 0.52, 0xff9ec4, 0xffe46b],
    [x + 2.35, 0.72, z - 1.1, 0.36, 0x90d8ff, 0xff7eb3],
    [x - 2.35, 0.25, z - 1.2, 0.46, 0xcfb0ff, 0x8ef2cf],
  ];
  for (const [gx, gy, gz, sz, boxCol, ribCol] of giftSpecs) {
    const box = new THREE.Mesh(
      new RoundedBoxGeometry(sz, sz, sz, 2, 0.04),
      new THREE.MeshStandardMaterial({ color: boxCol, roughness: 0.48 }),
    );
    box.position.set(gx, gy, gz);
    box.rotation.y = 0.25;
    box.castShadow = true;
    parent.add(box);
    const ribMat = new THREE.MeshStandardMaterial({ color: ribCol, roughness: 0.4 });
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(sz + 0.03, sz + 0.03, sz * 0.2), ribMat);
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(sz * 0.2, sz + 0.03, sz + 0.03), ribMat);
    box.add(r1, r2);
  }

  if (placed) {
    // Cozy bakery / market side dressing (no freestanding floating shop awning!)
    placeFirst(parent, ['pfHotDogCart'], x - 4.8, z - 0.3, {
      targetHeight: 2.1,
      rotY: 0.45,
    });
    obstacles.push({ kind: 'circle', x: x - 4.8, z: z - 0.3, r: 1.15 });

    placeFirst(parent, ['pfCargoCrateA'], x - 2.65, z + 0.3, { targetHeight: 0.95, rotY: 0.25 });
    placeFirst(parent, ['pfCargoCrateB'], x - 2.2, z + 0.85, { targetHeight: 0.72, rotY: -0.3 });
    placeFirst(parent, ['pfBarrelA'], x + 2.55, z + 0.2, { targetHeight: 1.0, rotY: 0.3 });
    placeFirst(parent, ['pfBarrelB'], x + 3.25, z + 0.55, { targetHeight: 0.85, rotY: -0.5 });
    placeFirst(parent, ['pfSandwichSign', 'pfSignA', 'kSign'], x + 3.1, z - 1.25, {
      targetHeight: 1.2,
      rotY: Math.PI - 0.35,
    });
    placeFirst(parent, ['pfFlowerPlanterB'], x - 2.8, z - 0.85, { targetHeight: 0.48, rotY: 0.15 });
    placeFirst(parent, ['pfFlowerPlanterA'], x + 4.3, z - 0.65, { targetHeight: 0.46, rotY: -0.3 });

    // Place MARKET_GOODS neatly INSIDE stall counter bounds!
    // Native stall-body: x[-0.98,0.98], z[-0.566,0.566], counter Y=0.90, crates x[-0.69,0.68] z[-0.21,0.21]
    const counterY = 0.9 * stallScale;
    const cols = 6;
    const rows = 2;
    const count = Math.min(cols * rows, MARKET_GOODS.length);
    for (let i = 0; i < count; i++) {
      const g = MARKET_GOODS[i]!;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const ox = ((col - (cols - 1) / 2) / cols) * 1.18 * stallScale;
      const oz = (row - 0.5) * 0.24 * stallScale;
      batcher.add(g, x + ox, z + oz, {
        targetHeight: 0.28 + hash2(i, 42) * 0.08,
        y: counterY + 0.02,
        rotY: hash2(i, 40) * Math.PI * 2,
        castShadow: false,
        receiveShadow: true,
        seatOnGround: true,
      });
    }

    // Static roof sign billboard (spin = false so it never bobs vertically!)
    const sign = addPropSprite(parent, 'propMarket', x, 4.15, z + 0.15, 2.0, undefined, false);
    if (sign) {
      sign.userData.zoneAction = 'market';
      zonePickables.push(sign);
    }
    return;
  }

  // Procedural fallback stall
  const wood = makeWoodTexture();
  const counter = new THREE.Mesh(
    new RoundedBoxGeometry(3.8, 1.0, 1.4, 4, 0.12),
    new THREE.MeshStandardMaterial({ map: wood, color: 0xe8c898 }),
  );
  counter.position.set(x, 0.6, z);
  counter.castShadow = true;
  parent.add(counter);
  addPropSprite(parent, 'propMarket', x, 3.2, z + 0.15, 2.1, undefined, false);
}

function addPond(
  parent: THREE.Object3D,
  x: number,
  z: number,
  animatables: THREE.Object3D[],
  obstacles: WorldObstacle[],
  batcher: InstancedBatcher,
  glowTex: THREE.CanvasTexture,
): THREE.ShaderMaterial {
  const rx = 4.3;
  const rz = 3.2;

  // Obstacle keeps player & squishies from walking onto water
  obstacles.push({ kind: 'circle', x, z, r: 3.15 });

  // Soft sandy/pebble shore bank (y = 0.012)
  const bank = new THREE.Mesh(
    new THREE.CircleGeometry(1, 48),
    new THREE.MeshStandardMaterial({ color: 0xdfd0a6, roughness: 1 }),
  );
  bank.scale.set(rx + 0.75, rz + 0.72, 1);
  bank.rotation.x = -Math.PI / 2;
  bank.position.set(x, 0.012, z);
  bank.receiveShadow = true;
  parent.add(bank);

  // Gorgeous animated translucent pond shader (y = 0.052)
  const pondMat = createPondShaderMaterial();
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 56), pondMat);
  water.scale.set(rx, rz, 1);
  water.rotation.x = -Math.PI / 2;
  water.position.set(x, 0.052, z);
  parent.add(water);

  // Cute wooden dock extending gently from south shore toward pasture path
  const wood = makeWoodTexture();
  const plankMat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.85, color: 0xd8aa78 });
  for (let i = 0; i < 6; i++) {
    const plank = new THREE.Mesh(new RoundedBoxGeometry(1.45, 0.08, 0.34, 2, 0.02), plankMat);
    plank.position.set(x, 0.14, z + rz - 0.65 + i * 0.38);
    plank.castShadow = true;
    plank.receiveShadow = true;
    parent.add(plank);
  }
  for (const dx of [-0.62, 0.62]) {
    for (const dz of [-0.5, 0.85]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.55, 8), plankMat);
      post.position.set(x + dx, 0.22, z + rz + dz);
      post.castShadow = true;
      parent.add(post);
    }
  }

  // Drifting lily pads + tiny lotus blossoms
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x4db364,
    roughness: 0.68,
    side: THREE.DoubleSide,
  });
  const lotusMat = new THREE.MeshStandardMaterial({
    color: 0xff9ec8,
    emissive: 0xff7fb6,
    emissiveIntensity: 0.14,
    roughness: 0.5,
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.35;
    const grp = new THREE.Group();
    const pad = new THREE.Mesh(new THREE.CircleGeometry(0.32 + hash2(i, 71) * 0.16, 14, 0, Math.PI * 1.82), padMat);
    pad.rotation.x = -Math.PI / 2;
    grp.add(pad);

    if (i % 2 === 0) {
      const blossom = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), lotusMat);
      blossom.position.y = 0.06;
      blossom.scale.y = 0.72;
      grp.add(blossom);
    }
    const dist = 0.46 + hash2(i, 72) * 0.24;
    grp.position.set(
      x + Math.cos(a) * rx * dist,
      0.085,
      z + Math.sin(a) * rz * dist,
    );
    grp.userData.bobLily = true;
    grp.userData.baseY = 0.085;
    grp.userData.phase = hash2(i, 73) * Math.PI * 2;
    parent.add(grp);
    animatables.push(grp);
  }

  // Shore rocks, cattails, bushes, bench & brass water butt
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const px = x + Math.cos(a) * (rx + 0.38);
    const pz = z + Math.sin(a) * (rz + 0.35);
    // Keep south dock opening clean
    if (Math.abs(px - x) < 1.3 && pz > z + rz - 0.3) continue;

    batcher.addAny(ROCK_KEYS, 1400 + i, px, pz, {
      targetHeight: 0.35 + hash2(i, 74) * 0.28,
      castShadow: false,
      receiveShadow: true,
    });
    if (i % 2 === 0) {
      batcher.add('pfCattail', x + Math.cos(a + 0.14) * (rx + 0.08), z + Math.sin(a + 0.14) * (rz + 0.08), {
        targetHeight: 1.15 + hash2(i, 75) * 0.35,
        castShadow: false,
      });
    }
    if (i % 3 === 1) {
      batcher.addAny(BUSH_KEYS, 1450 + i, x + Math.cos(a) * (rx + 1.15), z + Math.sin(a) * (rz + 1.1), {
        targetHeight: 0.9,
        castShadow: true,
      });
    }
  }
  placeFirst(parent, ['pfParkBench'], x + 5.6, z + 0.4, { targetHeight: 0.95, rotY: -Math.PI / 2 });
  placeFirst(parent, ['pfWaterButt'], x - 5.2, z + 0.6, { targetHeight: 1.15, rotY: 0.4 });
  placeFirst(parent, ['pfMushroom', 'kMushroomRed'], x - 4.7, z + 1.3, {
    targetHeight: 0.42,
    castShadow: false,
  });

  // ── Swimming Pastel Ducklings with animated water wakes! ──
  const duckSpecs: readonly [number, number, number, number, number][] = [
    [0xffe872, 1.8, 0.95, 0.42, 0.0],
    [0xfff5dc, 1.45, 0.8, 0.48, Math.PI * 0.85],
  ];
  const billMat = new THREE.MeshStandardMaterial({ color: 0xff9248, roughness: 0.42 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x2a1830, roughness: 0.25 });
  for (const [bodyCol, drx, drz, spd, ph] of duckSpecs) {
    const duck = new THREE.Group();
    const dMat = new THREE.MeshStandardMaterial({ color: bodyCol, roughness: 0.55 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), dMat);
    body.scale.set(0.95, 0.72, 1.25);
    body.position.y = 0.06;
    body.castShadow = true;
    duck.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), dMat);
    head.position.set(0, 0.19, 0.14);
    duck.add(head);
    const bill = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.1, 6), billMat);
    bill.rotation.x = Math.PI * 0.52;
    bill.position.set(0, 0.18, 0.26);
    duck.add(bill);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 5), eyeMat);
      eye.position.set(side * 0.055, 0.22, 0.22);
      duck.add(eye);
    }
    const wake = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.24, 18),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.4,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    wake.rotation.x = -Math.PI / 2;
    wake.position.y = -0.01;
    duck.add(wake);

    duck.position.set(x, 0.08, z);
    duck.userData = { duckSwim: true, cx: x, cz: z, rx: drx, rz: drz, spd, ph, wake };
    parent.add(duck);
    animatables.push(duck);
  }

  // ── Darting Golden & Coral Koi Fish beneath translucent water ──
  const koiColors = [0xff7a4a, 0xffd258, 0xff94b4];
  for (let i = 0; i < 3; i++) {
    const koi = new THREE.Group();
    const kMat = new THREE.MeshStandardMaterial({ color: koiColors[i]!, roughness: 0.35 });
    const kBody = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), kMat);
    kBody.scale.set(0.58, 0.4, 1.55);
    koi.add(kBody);
    const kTail = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.14, 4), kMat);
    kTail.rotation.x = -Math.PI / 2;
    kTail.position.z = -0.2;
    koi.add(kTail);
    koi.userData = {
      koiSwim: true,
      cx: x + (i - 1) * 0.55,
      cz: z,
      rx: 1.5 + i * 0.55,
      rz: 1.05 + i * 0.35,
      spd: 0.55 + i * 0.14,
      ph: i * 2.1,
    };
    parent.add(koi);
    animatables.push(koi);
  }

  // ── Cozy Stone Mini-Waterfall Spout on North Rim + Splashing Droplets ──
  const wfX = x - 0.8;
  const wfZ = z - rz + 0.15;
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8e968e, roughness: 0.92 });
  const mossyMat = new THREE.MeshStandardMaterial({ color: 0x6ba068, roughness: 0.9 });
  const baseRock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75, 1), rockMat);
  baseRock.scale.set(1.25, 0.85, 0.95);
  baseRock.position.set(wfX, 0.48, wfZ - 0.2);
  baseRock.castShadow = true;
  parent.add(baseRock);
  const topRock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.52, 1), mossyMat);
  topRock.scale.set(1.1, 0.72, 0.95);
  topRock.position.set(wfX, 1.05, wfZ - 0.32);
  topRock.castShadow = true;
  parent.add(topRock);
  const stream = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.18, 0.95, 10),
    new THREE.MeshBasicMaterial({ color: 0x9cf2ff, transparent: true, opacity: 0.65 }),
  );
  stream.position.set(wfX, 0.52, wfZ + 0.26);
  stream.rotation.x = 0.42;
  parent.add(stream);

  const dropCount = 14;
  const dropPos = new Float32Array(dropCount * 3);
  const dropGeo = new THREE.BufferGeometry();
  dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPos, 3));
  const dropPts = new THREE.Points(
    dropGeo,
    new THREE.PointsMaterial({
      color: 0xe6fbff,
      map: glowTex,
      size: 0.26,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  dropPts.userData = { splashDrops: true, sx: wfX, sz: wfZ + 0.1 };
  parent.add(dropPts);
  animatables.push(dropPts);

  // ── Hovering Turquoise Dragonflies skimming above the pond ──
  const dfBodyMat = new THREE.MeshBasicMaterial({ color: 0x38d8f0 });
  const dfWingMat = new THREE.MeshBasicMaterial({
    color: 0xe4fcff,
    transparent: true,
    opacity: 0.68,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 2; i++) {
    const df = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.01, 0.24, 5), dfBodyMat);
    body.rotation.x = Math.PI / 2;
    df.add(body);
    for (const side of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.045), dfWingMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(side * 0.09, 0.01, 0.02);
      df.add(w);
    }
    df.userData = { dragonfly: true, cx: x, cz: z, ph: i * 3.1 };
    parent.add(df);
    animatables.push(df);
  }

  return pondMat;
}

function addFarmhouse(
  parent: THREE.Object3D,
  x: number,
  z: number,
  obstacles: WorldObstacle[],
  smokeGroup: THREE.Group,
  smokeTex: THREE.CanvasTexture,
  animatables: THREE.Object3D[],
  batcher: InstancedBatcher,
  windowGlows: THREE.Mesh[],
) {
  // Generously scaled Mushroom Cottage (5.2m tall, towering warmly over ~2.2m farmer!)
  const faceAngle = Math.atan2(4.2 - z, 0 - x);
  const placed =
    placeModel(parent, 'pfMushroomCottage', x, z, {
      targetHeight: 5.2,
      rotY: faceAngle,
      castShadow: true,
      receiveShadow: true,
    }) != null;

  obstacles.push({ kind: 'circle', x, z, r: 2.75 });
  addChimneySmoke(smokeGroup, smokeTex, x - 0.6, 5.15, z - 0.4, animatables);

  // Soft warm dusk/night cottage window glow
  const cottageGlow = new THREE.Mesh(
    new THREE.CircleGeometry(0.45, 16),
    new THREE.MeshBasicMaterial({
      color: 0xffd278,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  cottageGlow.position.set(x + 1.95, 1.55, z + 0.95);
  cottageGlow.rotation.y = faceAngle;
  parent.add(cottageGlow);
  windowGlows.push(cottageGlow);

  if (placed) {
    batcher.add('pfPathRound', x + 2.8, z + 1.1, {
      targetWidth: 1.6,
      y: 0.028,
      castShadow: false,
      receiveShadow: true,
    });
    placeFirst(parent, ['pfFlowerPlanterA'], x + 2.4, z + 2.4, { targetHeight: 0.52, rotY: faceAngle });
    placeFirst(parent, ['pfFlowerPlanterB'], x - 2.6, z + 2.2, { targetHeight: 0.54, rotY: faceAngle + 0.25 });
    placeFirst(parent, ['pfBirdhouse'], x + 3.4, z - 1.6, { targetHeight: 1.8, rotY: -0.4 });
    placeFirst(parent, ['pfLedgePlanter'], x - 3.2, z - 0.6, { targetHeight: 0.5, rotY: 0.6 });
    batcher.addAny(BUSH_KEYS, 1500, x - 3.2, z + 1.2, { targetHeight: 1.05, castShadow: true });
    batcher.addAny(BUSH_KEYS, 1501, x + 2.2, z - 2.7, { targetHeight: 0.95, castShadow: true });
    return;
  }

  // Procedural fallback cottage
  const stucco = makeStuccoTexture('#fff5e8');
  const body = new THREE.Mesh(
    new RoundedBoxGeometry(4.0, 2.7, 3.6, 5, 0.2),
    new THREE.MeshStandardMaterial({ map: stucco, roughness: 0.88 }),
  );
  body.position.set(x, 1.35, z);
  body.castShadow = true;
  body.receiveShadow = true;
  parent.add(body);
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(3.4, 1.9, 4, 1),
    new THREE.MeshStandardMaterial({ color: 0xe07070, roughness: 0.62 }),
  );
  roof.position.set(x, 3.55, z);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  parent.add(roof);
}

function addYardProps(
  parent: THREE.Object3D,
  glowTex: THREE.CanvasTexture,
  lanternHalos: THREE.Sprite[],
  lanternBulbs: THREE.Mesh[],
  lanternPools: THREE.Mesh[],
  obstacles: WorldObstacle[],
  animatables: THREE.Object3D[],
  batcher: InstancedBatcher,
): { halo: THREE.Sprite | null; flames: THREE.Mesh[]; embers: THREE.Points } {
  // 8 cozy lantern posts using emissive bulbs + additive halos + warm grass light pools!
  const lamps: [number, number][] = [
    [-4.6, 6.2],
    [4.6, 6.2],
    [-9.5, -4.5],
    [9.5, -4.5],
    [-3.6, 12.2],
    [3.6, 12.2],
    [-5.8, -12.6],
    [5.8, -12.6],
  ];
  const poolGeo = new THREE.CircleGeometry(1.9, 24);
  for (let i = 0; i < lamps.length; i++) {
    const [lx, lz] = lamps[i]!;
    placeFirst(parent, ['pfLanternPost', 'pfDockLantern', 'pfBrassLamp'], lx, lz, {
      targetHeight: 2.45,
      castShadow: true,
    });
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffe4a0, transparent: true, opacity: 0.45 }),
    );
    bulb.position.set(lx, 2.22, lz);
    parent.add(bulb);
    lanternBulbs.push(bulb);

    const haloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffc878,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(lx, 2.22, lz);
    halo.scale.set(2.2, 2.2, 1);
    parent.add(halo);
    lanternHalos.push(halo);

    // Warm radial lantern light pool on the grass
    const pool = new THREE.Mesh(
      poolGeo,
      new THREE.MeshBasicMaterial({
        map: glowTex,
        color: 0xffcf82,
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(lx, 0.026, lz);
    parent.add(pool);
    lanternPools.push(pool);
  }

  // Seating benches flanking the courtyard (clear of paths & spawn!)
  placeFirst(parent, ['pfParkBench'], 5.8, 1.5, { targetHeight: 0.92, rotY: -0.95 });
  placeFirst(parent, ['pfPicnic', 'pfCampPicnic'], -14.8, -10.8, { targetHeight: 0.85, rotY: 0.8 });
  placeFirst(parent, ['pfParkBench'], 14.5, 11.5, { targetHeight: 0.92, rotY: -0.5 });

  // Warm cozy campfire nook east of courtyard (balancing Mushroom Cottage on west!)
  const cfx = 8.2;
  const cfz = 4.2;
  placeModel(parent, 'kCampfire', cfx, cfz, {
    targetWidth: 1.45,
    castShadow: false,
    receiveShadow: true,
  });
  obstacles.push({ kind: 'circle', x: cfx, z: cfz, r: 0.85 });

  const flames: THREE.Mesh[] = [];
  const flameSpecs: readonly [number, number, number, number, number, number][] = [
    [0, 0.34, 0, 0.24, 0.62, 0xff6e2e],
    [0.08, 0.28, 0.06, 0.16, 0.44, 0xffb238],
    [-0.07, 0.26, -0.05, 0.14, 0.38, 0xffe872],
  ];
  for (const [ox, oy, oz, rad, h, col] of flameSpecs) {
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(rad, h, 7),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.92 }),
    );
    flame.position.set(cfx + ox, oy, cfz + oz);
    parent.add(flame);
    flames.push(flame);
  }

  const cfHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xff8c42,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  cfHalo.position.set(cfx, 0.62, cfz);
  cfHalo.scale.set(1.85, 1.85, 1);
  parent.add(cfHalo);

  // Cute seating log beside campfire + 2 marshmallow roasting sticks!
  placeFirst(parent, ['pfFallenLog', 'kLog'], cfx + 1.55, cfz + 0.5, {
    targetWidth: 1.8,
    rotY: -1.15,
  });

  const stickMat = new THREE.MeshStandardMaterial({ color: 0x9b6b42, roughness: 0.85 });
  const mallowMat = new THREE.MeshStandardMaterial({ color: 0xfff8f0, roughness: 0.6 });
  for (const [ox, oz, rotY] of [
    [0.85, 0.45, -2.3],
    [0.72, -0.55, -0.75],
  ] as const) {
    const skewer = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.95, 6), stickMat);
    stick.rotation.z = 0.65;
    skewer.add(stick);
    const mallow = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.09, 8), mallowMat);
    mallow.position.set(-0.26, 0.34, 0);
    mallow.rotation.z = 0.65;
    skewer.add(mallow);
    skewer.position.set(cfx + ox, 0.25, cfz + oz);
    skewer.rotation.y = rotY;
    parent.add(skewer);
  }

  // Rising glowing orange-gold campfire ember sparks
  const emberCount = 14;
  const emberPositions = new Float32Array(emberCount * 3);
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
  const campfireEmbers = new THREE.Points(
    emberGeo,
    new THREE.PointsMaterial({
      color: 0xffb24c,
      map: glowTex,
      size: 0.24,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  parent.add(campfireEmbers);

  // Warm campfire ground light pool
  const cfPool = new THREE.Mesh(
    poolGeo,
    new THREE.MeshBasicMaterial({
      map: glowTex,
      color: 0xff9442,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  cfPool.rotation.x = -Math.PI / 2;
  cfPool.scale.setScalar(1.3);
  cfPool.position.set(cfx, 0.026, cfz);
  parent.add(cfPool);
  lanternPools.push(cfPool);

  // Cozy haystacks & crates framing the pasture & workshop
  batcher.add('pfHaystack', 7.8, -13.6, { targetHeight: 1.35, rotY: 0.5, castShadow: true });
  batcher.add('pfHaystack', 8.9, -14.2, { targetHeight: 1.05, rotY: -0.3, castShadow: true });

  // Subtle decorative flowerbed ring around central courtyard
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.14;
    const fx = Math.cos(a) * 6.0;
    const fz = 4.2 + Math.sin(a) * 6.0;
    if (
      distToSegment(fx, fz, 0, 4.2, -12, -8) < 1.35 ||
      distToSegment(fx, fz, 0, 4.2, 12, -8) < 1.35 ||
      distToSegment(fx, fz, 0, 4.2, 0, 14) < 1.35 ||
      distToSegment(fx, fz, 0, 4.2, 0, -13.2) < 1.35
    ) {
      continue;
    }
    batcher.addAny(FLOWER_KEYS, 1600 + i, fx, fz, {
      targetHeight: 0.44,
      castShadow: false,
      receiveShadow: false,
    });
  }

  // Silence unused lint check if no animatables added here
  void animatables;
  return { halo: cfHalo, flames, embers: campfireEmbers };
}

// ─── Storybook Hillside Windmill ────────────────────────

function addHillsideWindmill(
  parent: THREE.Object3D,
  x: number,
  z: number,
  animatables: THREE.Object3D[],
  windowGlows: THREE.Mesh[],
) {
  const mill = new THREE.Group();
  mill.position.set(x, 2.2, z);
  mill.rotation.y = Math.atan2(-x, 4 - z);

  const towerMat = new THREE.MeshStandardMaterial({
    map: makeStuccoTexture('#fff4e4'),
    roughness: 0.88,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xe67a6e, roughness: 0.65 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9b6640, roughness: 0.8 });
  const sailMat = new THREE.MeshStandardMaterial({
    color: 0xfff8ec,
    roughness: 0.72,
    side: THREE.DoubleSide,
  });

  const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.55, 8.6, 12), towerMat);
  tower.position.y = 4.3;
  tower.castShadow = true;
  mill.add(tower);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.25, 2.9, 12), roofMat);
  roof.position.y = 9.95;
  roof.castShadow = true;
  mill.add(roof);

  // Cute glowing windmill window
  const wGlow = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 12),
    new THREE.MeshBasicMaterial({
      color: 0xffd278,
      transparent: true,
      opacity: 0.25,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  wGlow.position.set(0, 4.4, 2.15);
  mill.add(wGlow);
  windowGlows.push(wGlow);

  // Turning 4-blade windmill rotor!
  const rotor = new THREE.Group();
  rotor.position.set(0, 7.6, 2.1);
  rotor.userData = { spinZ: true, spinSpeed: 0.42 };
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.55, 10), woodMat);
  hub.rotation.x = Math.PI / 2;
  rotor.add(hub);

  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i / 4) * Math.PI * 2;
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.6, 0.14), woodMat);
    spar.position.y = 2.3;
    arm.add(spar);
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 3.5), sailMat);
    sail.position.set(0.56, 2.7, 0.02);
    arm.add(sail);
    rotor.add(arm);
  }
  mill.add(rotor);
  animatables.push(rotor);
  parent.add(mill);
}

// ─── Wooden Courtyard Directional Signpost ──────────────

function addCourtyardSignpost(
  parent: THREE.Object3D,
  x: number,
  z: number,
  obstacles: WorldObstacle[],
) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xa46f46, roughness: 0.85 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.85, 8), woodMat);
  post.position.y = 0.92;
  post.castShadow = true;
  g.add(post);

  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), woodMat);
  cap.position.y = 1.86;
  g.add(cap);

  const planks: readonly [number, number, number][] = [
    [1.56, -0.75, 0xffb070], // Workshop
    [1.36, 0.05, 0x7ef0c8], // Pasture
    [1.16, 0.78, 0xff8ec8], // Breeding
    [0.96, 2.95, 0xffd700], // Gift Stall
  ];
  for (const [py, yaw, tipCol] of planks) {
    const holder = new THREE.Group();
    holder.position.y = py;
    holder.rotation.y = yaw;
    const board = new THREE.Mesh(
      new RoundedBoxGeometry(0.16, 0.16, 0.72, 2, 0.02),
      new THREE.MeshStandardMaterial({ color: 0xd8a878, roughness: 0.78 }),
    );
    board.position.z = 0.3;
    board.castShadow = true;
    holder.add(board);
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.1, 0.18, 4),
      new THREE.MeshStandardMaterial({ color: tipCol, roughness: 0.55 }),
    );
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.72;
    holder.add(tip);
    g.add(holder);
  }
  parent.add(g);
  obstacles.push({ kind: 'circle', x, z, r: 0.35 });
}

// ─── Pasture Spinning Pinwheels & Mushroom Fairy Ring ───

function addPastureDecorations(
  parent: THREE.Object3D,
  x: number,
  z: number,
  animatables: THREE.Object3D[],
) {
  const wheelSpecs: readonly [number, number, number, number][] = [
    [x - 3.6, z + 1.8, 0xff8ec8, 2.4],
    [x + 3.6, z + 1.6, 0x84d0ff, 2.1],
    [x + 3.2, z - 2.6, 0xffe066, 2.7],
  ];
  const stickMat = new THREE.MeshStandardMaterial({ color: 0xd8b080, roughness: 0.8 });
  const bladeColors = [0xff8ec8, 0xffe066, 0x7ef0c8, 0x84d0ff, 0xcfb0ff];
  for (let i = 0; i < wheelSpecs.length; i++) {
    const [px, pz, hubCol, speed] = wheelSpecs[i]!;
    const g = new THREE.Group();
    g.position.set(px, 0, pz);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 1.05, 6), stickMat);
    stick.position.y = 0.52;
    stick.castShadow = true;
    g.add(stick);

    const head = new THREE.Group();
    head.position.set(0, 1.02, 0.04);
    head.userData = { spinZ: true, spinSpeed: speed };
    for (let b = 0; b < 5; b++) {
      const blade = new THREE.Mesh(
        new THREE.ConeGeometry(0.11, 0.28, 3),
        new THREE.MeshStandardMaterial({
          color: bladeColors[(b + i) % bladeColors.length]!,
          roughness: 0.45,
          side: THREE.DoubleSide,
        }),
      );
      const a = (b / 5) * Math.PI * 2;
      blade.position.set(Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0);
      blade.rotation.z = a - Math.PI / 2;
      head.add(blade);
    }
    const center = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 8, 6),
      new THREE.MeshStandardMaterial({ color: hubCol, roughness: 0.35 }),
    );
    head.add(center);
    g.add(head);
    animatables.push(head);
    parent.add(g);
  }

  // Tiny cute pastel mushroom fairy-ring framing the pasture edge
  const stemMat = new THREE.MeshStandardMaterial({ color: 0xfff4e6, roughness: 0.8 });
  const capCols = [0xff86b2, 0xffb88c, 0xc8a4ff, 0xffe46b];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.38;
    const mx = x + Math.cos(a) * 3.95;
    const mz = z + Math.sin(a) * 3.95;
    if (Math.abs(mx - x) < 1.5) continue; // Keep north/south path clear
    const m = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.14, 6), stemMat);
    stem.position.y = 0.07;
    m.add(stem);
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: capCols[i % capCols.length]!, roughness: 0.55 }),
    );
    cap.position.y = 0.13;
    m.add(cap);
    m.position.set(mx, 0, mz);
    parent.add(m);
  }
}

// ─── Hanging Warm Fairy-Light Catenary Garlands ─────────

function addFairyLightGarlands(
  parent: THREE.Object3D,
  glowTex: THREE.CanvasTexture,
  lanternBulbs: THREE.Mesh[],
  lanternHalos: THREE.Sprite[],
) {
  const spans: readonly [[number, number, number], [number, number, number]][] = [
    [[-4.6, 2.35, 6.2], [-9.5, 2.35, -4.5]],
    [[4.6, 2.35, 6.2], [9.5, 2.35, -4.5]],
    [[-3.6, 2.35, 12.2], [3.6, 2.35, 12.2]],
  ];
  const cordMat = new THREE.MeshBasicMaterial({ color: 0x4b3848 });
  const bulbCols = [0xffe894, 0xffb6d9, 0x9cf2d8, 0xb6dfff, 0xffd288];

  for (const [a, b] of spans) {
    const p0 = new THREE.Vector3(a[0], a[1], a[2]);
    const p2 = new THREE.Vector3(b[0], b[1], b[2]);
    const mid = p0.clone().add(p2).multiplyScalar(0.5);
    mid.y -= 0.55;
    const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2);
    const cord = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.015, 5, false), cordMat);
    parent.add(cord);

    const bulbs = 7;
    for (let i = 1; i <= bulbs; i++) {
      const pt = curve.getPoint(i / (bulbs + 1));
      const col = bulbCols[i % bulbCols.length]!;
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.068, 7, 5),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55 }),
      );
      bulb.position.copy(pt).add(new THREE.Vector3(0, -0.06, 0));
      parent.add(bulb);
      lanternBulbs.push(bulb);

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: col,
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      halo.position.copy(bulb.position);
      halo.scale.set(0.85, 0.85, 1);
      parent.add(halo);
      lanternHalos.push(halo);
    }
  }
}

function addAmbientDressing(
  parent: THREE.Object3D,
  obstacles: WorldObstacle[],
  batcher: InstancedBatcher,
) {
  // Background landmark structures with proper collision obstacles
  placeFirst(parent, ['pfGreenhouse'], -20.5, -1.5, { targetHeight: 3.3, rotY: 0.25 });
  obstacles.push({ kind: 'box', x: -20.5, z: -1.5, hw: 4.1, hd: 2.2 });

  placeFirst(parent, ['pfWaterTower'], 20.5, -4.5, { targetHeight: 8.5, rotY: 0.3 });
  obstacles.push({ kind: 'circle', x: 20.5, z: -4.5, r: 1.9 });

  placeFirst(parent, ['pfOuthouse'], -21.5, 6.2, { targetHeight: 2.5, rotY: 0.5 });
  obstacles.push({ kind: 'box', x: -21.5, z: 6.2, hw: 1.1, hd: 1.1 });

  placeModel(parent, 'kTent', 21.8, -11.2, { targetHeight: 2.1, rotY: -0.95 });
  obstacles.push({ kind: 'circle', x: 21.8, z: -11.2, r: 1.4 });

  placeFirst(parent, ['pfBirdhouse'], 10.6, 8.2, { targetHeight: 1.85, rotY: -0.4 });
  batcher.add('pfMushroom', -17.5, -9.8, { targetHeight: 0.42, castShadow: false });
  batcher.add('kMushroomTan', 15.2, 9.8, { targetHeight: 0.44, castShadow: false });
  batcher.add('pfFern', -16.5, -10.5, { targetHeight: 0.65, castShadow: false });
  batcher.add('kStump', -15.5, -11.2, { targetHeight: 0.5, castShadow: true });
}

// ─── Procedural Fallbacks ───────────────────────────────

function addFallbackTree(parent: THREE.Object3D, x: number, z: number, scale = 1) {
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18 * scale, 0.28 * scale, 1.6 * scale, 8),
    new THREE.MeshStandardMaterial({ color: 0xb68658, roughness: 0.88, map: makeWoodTexture() }),
  );
  trunk.position.set(x, 0.8 * scale, z);
  trunk.castShadow = true;
  parent.add(trunk);

  const leafMat = new THREE.MeshStandardMaterial({ map: makeLeavesTexture(), roughness: 0.72 });
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.15 * scale, 12, 10), leafMat);
  canopy.position.set(x, 2.2 * scale, z);
  canopy.scale.y = 0.9;
  canopy.castShadow = true;
  parent.add(canopy);
}

function addFallbackBush(parent: THREE.Object3D, x: number, z: number, targetH: number) {
  const b = new THREE.Mesh(
    new THREE.SphereGeometry(targetH * 0.58, 10, 8),
    new THREE.MeshStandardMaterial({ map: makeLeavesTexture(), color: 0xe8ffe8, roughness: 0.8 }),
  );
  b.position.set(x, targetH * 0.42, z);
  b.scale.y = 0.78;
  b.castShadow = true;
  parent.add(b);
}

function addFallbackFlower(parent: THREE.Object3D, x: number, z: number, seed: number) {
  const colors = [0xff6eb4, 0xffe066, 0x8ec8ff, 0xc8a0ff, 0xff9f6e];
  const color = colors[seed % colors.length]!;
  const petal = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 6, 5),
    new THREE.MeshStandardMaterial({ color, roughness: 0.55 }),
  );
  petal.position.set(x, 0.22, z);
  petal.scale.y = 0.5;
  parent.add(petal);
}

function addFallbackGrassTuft(parent: THREE.Object3D, x: number, z: number, seed: number) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x4aab40, roughness: 0.9 });
  const blade = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.34, 4), mat);
  blade.position.set(x, 0.16, z);
  blade.rotation.z = (hash2(seed, 51) - 0.5) * 0.35;
  parent.add(blade);
}

function makeCloudMesh(seed: number): { group: THREE.Group; mat: THREE.MeshStandardMaterial } {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    transparent: true,
    opacity: 0.84,
    emissive: 0xfff8f0,
    emissiveIntensity: 0.14,
  });
  const parts = [
    [0, 0, 0, 1.6],
    [1.35, 0.1, 0.2, 1.2],
    [-1.25, 0.05, -0.15, 1.1],
    [0.35, 0.48, 0, 1.0],
    [-0.4, 0.4, 0.2, 0.9],
  ] as const;
  for (const [px, py, pz, r] of parts) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat);
    m.position.set(px, py, pz);
    m.scale.y = 0.52;
    g.add(m);
  }
  g.scale.setScalar(1.3 + hash2(seed, 60) * 1.0);
  return { group: g, mat };
}

function makeSunMotes(glowTex: THREE.CanvasTexture): THREE.Points {
  const count = 42;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = hash2(i, 241) * Math.PI * 2;
    const r = 2 + hash2(i, 242) * 20;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = 0.8 + hash2(i, 243) * 3.4;
    positions[i * 3 + 2] = Math.sin(a) * r;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const pts = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      color: 0xfff4bc,
      map: glowTex,
      size: 0.22,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  pts.userData.sunMotes = true;
  return pts;
}

function makeSoaringBirds(): THREE.Group {
  const group = new THREE.Group();
  group.userData.soaringBirds = true;
  const wingGeo = new THREE.PlaneGeometry(0.48, 0.14);
  wingGeo.translate(0.24, 0, 0);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xfffdf8,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 6; i++) {
    const bird = new THREE.Group();
    const wL = new THREE.Mesh(wingGeo, mat);
    wL.rotation.x = Math.PI / 2;
    const wR = new THREE.Mesh(wingGeo, mat);
    wR.rotation.x = Math.PI / 2;
    wR.scale.x = -1;
    bird.add(wL, wR);
    bird.userData = {
      rad: 24 + (i % 3) * 9,
      spd: 0.12 + (i % 2) * 0.04,
      ph: i * 1.15,
      baseY: 16 + (i % 3) * 3.5,
      wL,
      wR,
    };
    group.add(bird);
  }
  return group;
}

// ─── Particles: Soft Fireflies, 3D Butterflies & Weather ──

function makeSparkleField(glowTex: THREE.CanvasTexture): THREE.Points {
  const count = 56;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = hash2(i, 81) * Math.PI * 2;
    const r = 4.5 + hash2(i, 82) * 21.5;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = 1.1 + hash2(i, 83) * 2.8;
    positions[i * 3 + 2] = Math.sin(a) * r;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xffe898,
    map: glowTex,
    size: 0.42,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.userData.sparkleField = true;
  return pts;
}

function makeButterflyField(): THREE.Group {
  const group = new THREE.Group();
  group.userData.butterflyField = true;
  const count = 14;
  const palette = [0xffe46b, 0xff94cc, 0x8ceeff, 0xd4b2ff, 0xffb884];
  const wingGeo = new THREE.CircleGeometry(0.11, 7);
  wingGeo.scale(1.15, 0.72, 1);
  wingGeo.translate(0.1, 0, 0);
  const bodyGeo = new THREE.CapsuleGeometry(0.016, 0.08, 3, 6);

  for (let i = 0; i < count; i++) {
    const bf = new THREE.Group();
    const col = palette[i % palette.length]!;
    const wingMat = new THREE.MeshBasicMaterial({
      color: col,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    });
    const body = new THREE.Mesh(bodyGeo, new THREE.MeshBasicMaterial({ color: 0x3b2540 }));
    body.rotation.x = Math.PI / 2;
    bf.add(body);

    const wingL = new THREE.Mesh(wingGeo, wingMat);
    wingL.rotation.x = Math.PI / 2;
    bf.add(wingL);

    const wingR = new THREE.Mesh(wingGeo, wingMat);
    wingR.rotation.x = Math.PI / 2;
    wingR.scale.x = -1;
    bf.add(wingR);

    const a = hash2(i, 84) * Math.PI * 2;
    const r = 3.5 + hash2(i, 85) * 18;
    const ox = Math.cos(a) * r;
    const oy = 0.95 + hash2(i, 86) * 1.9;
    const oz = Math.sin(a) * r;
    bf.position.set(ox, oy, oz);
    bf.userData = { ox, oy, oz, ph: i * 1.73, wingL, wingR };
    group.add(bf);
  }
  return group;
}

function makePetalField(): THREE.Points {
  const count = 90;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (hash2(i, 201) - 0.5) * 44;
    positions[i * 3 + 1] = 1 + hash2(i, 202) * 14;
    positions[i * 3 + 2] = (hash2(i, 203) - 0.5) * 44;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    map: makePetalTexture(),
    size: 0.36,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.userData.petalField = true;
  return pts;
}

function makeRainField(): THREE.Points {
  const count = 110;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (hash2(i, 211) - 0.5) * 46;
    positions[i * 3 + 1] = 1 + hash2(i, 212) * 18;
    positions[i * 3 + 2] = (hash2(i, 213) - 0.5) * 46;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xbceeff,
    map: makeGlowSpriteTexture(),
    size: 0.24,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.userData.rainField = true;
  return pts;
}

function makeRainbowArch(): THREE.Group {
  const g = new THREE.Group();
  const colors = [0xff86b2, 0xffb870, 0xfff07a, 0x8ef0b8, 0x84d2ff, 0xc8a4ff];
  for (let i = 0; i < colors.length; i++) {
    const r = 34 - i * 0.9;
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(r, 0.48, 8, 64, Math.PI),
      new THREE.MeshBasicMaterial({
        color: colors[i]!,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
    );
    g.add(band);
  }
  g.position.set(0, -1, -30);
  g.rotation.y = 0.14;
  return g;
}

function makeShootingStars(parent: THREE.Object3D): THREE.Mesh[] {
  const list: THREE.Mesh[] = [];
  const geo = new THREE.CylinderGeometry(0.05, 0.01, 4.8, 6);
  geo.rotateZ(Math.PI * 0.36);
  for (let i = 0; i < 4; i++) {
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color: 0xfff5c0,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    mesh.visible = false;
    parent.add(mesh);
    list.push(mesh);
  }
  return list;
}

// ─── Interactive Meadow Fluff Puffs ─────────────────────

function buildFluffPuffs(
  parent: THREE.Object3D,
  glowTex: THREE.CanvasTexture,
): { fluffGroup: THREE.Group; fluffPuffs: FluffPuff[] } {
  const fluffGroup = new THREE.Group();
  fluffGroup.name = 'meadowFluffPuffs';
  parent.add(fluffGroup);

  const spots: readonly [number, number][] = [
    [-2.8, -8.5],
    [2.9, -9.8],
    [-4.8, -11.4],
    [5.2, -11.2],
    [-5.6, -2.5],
    [5.8, -3.2],
    [-2.4, 9.8],
  ];
  const puffColors = [0xfff6ff, 0xe8fff6, 0xfff9e2, 0xf2eaff, 0xffeef6];
  const puffGeo = new THREE.SphereGeometry(0.24, 12, 10);
  const subGeo = new THREE.SphereGeometry(0.16, 10, 8);
  const fluffPuffs: FluffPuff[] = [];

  for (let i = 0; i < spots.length; i++) {
    const [x, z] = spots[i]!;
    const g = new THREE.Group();
    const col = puffColors[i % puffColors.length]!;
    const mat = new THREE.MeshPhysicalMaterial({
      color: col,
      roughness: 0.65,
      sheen: 0.8,
      sheenColor: new THREE.Color(0xffffff),
      emissive: new THREE.Color(col),
      emissiveIntensity: 0.22,
    });
    const core = new THREE.Mesh(puffGeo, mat);
    core.castShadow = true;
    core.userData.fluffId = i;
    g.add(core);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4;
      const lobe = new THREE.Mesh(subGeo, mat);
      lobe.position.set(Math.cos(a) * 0.16, -0.03 + (k % 2) * 0.08, Math.sin(a) * 0.16);
      lobe.userData.fluffId = i;
      g.add(lobe);
    }
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xb8ffe4,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    halo.scale.set(1.15, 1.15, 1);
    halo.userData.fluffId = i;
    g.add(halo);

    g.position.set(x, 0.36, z);
    g.userData.fluffId = i;
    fluffGroup.add(g);
    fluffPuffs.push({
      id: i,
      mesh: g,
      x,
      z,
      active: true,
      respawnTimer: 0,
      phase: i * 1.15,
    });
  }
  return { fluffGroup, fluffPuffs };
}

// ─── Bouncy Courtyard Beach Ball Toy ────────────────────

function buildBeachBall(parent: THREE.Object3D): BeachBallState {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const stripes = ['#ff7eb3', '#ffffff', '#ffe866', '#ffffff', '#7ef0c8', '#ffffff', '#84d0ff', '#ffffff'];
  const sw = c.width / stripes.length;
  stripes.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(i * sw, 0, sw + 1, c.height);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const radius = 0.34;
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 20, 14),
    new THREE.MeshPhysicalMaterial({
      map: tex,
      roughness: 0.25,
      clearcoat: 0.7,
      clearcoatRoughness: 0.15,
    }),
  );
  mesh.position.set(2.4, radius, 5.2);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.isBeachBall = true;
  parent.add(mesh);
  return { mesh, vx: 0, vy: 0, vz: 0, radius };
}

// ─── Visually Evolving Building Upgrades ────────────────

function buildUpgradeDecorations(
  parent: THREE.Object3D,
  glowTex: THREE.CanvasTexture,
  animatables: THREE.Object3D[],
) {
  const makeGroup = (name: string) => {
    const g = new THREE.Group();
    g.name = name;
    g.visible = false;
    parent.add(g);
    return g;
  };

  // Workshop Lv 2: warm fairy light garland + pastel fluff spools
  const workshopLv2 = makeGroup('upgrade_workshop_lv2');
  const bulbColors = [0xff8ec8, 0xffe866, 0x7ef0c8, 0x84d0ff, 0xc8a0ff];
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const bx = -14.8 + t * 5.6;
    const by = 3.55 - Math.sin(t * Math.PI) * 0.45;
    const bz = -8.15;
    const col = bulbColors[i % bulbColors.length]!;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 6),
      new THREE.MeshBasicMaterial({ color: col }),
    );
    bulb.position.set(bx, by, bz);
    workshopLv2.add(bulb);
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: col,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    sp.position.set(bx, by, bz);
    sp.scale.set(0.9, 0.9, 1);
    workshopLv2.add(sp);
  }
  for (let i = 0; i < 3; i++) {
    const spool = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.46, 12),
      new THREE.MeshStandardMaterial({ color: bulbColors[i]!, roughness: 0.5 }),
    );
    spool.position.set(-8.6 + i * 0.55, 0.24, -7.8 + (i % 2) * 0.4);
    spool.castShadow = true;
    workshopLv2.add(spool);
  }

  // Workshop Lv 3: festive bunting flags + spinning golden star atop cabin!
  const workshopLv3 = makeGroup('upgrade_workshop_lv3');
  const flagGeo = new THREE.ConeGeometry(0.2, 0.36, 3);
  flagGeo.rotateX(Math.PI);
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const flag = new THREE.Mesh(
      flagGeo,
      new THREE.MeshStandardMaterial({ color: bulbColors[i % bulbColors.length]!, roughness: 0.45 }),
    );
    flag.position.set(-15.2 + t * 6.4, 4.15 - Math.sin(t * Math.PI) * 0.5, -8.0);
    workshopLv3.add(flag);
  }
  const starTop = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.45, 0),
    new THREE.MeshStandardMaterial({
      color: 0xffe066,
      emissive: 0xffb830,
      emissiveIntensity: 0.55,
      metalness: 0.4,
      roughness: 0.2,
    }),
  );
  starTop.position.set(-12, 6.2, -10.6);
  starTop.userData.spin = true;
  workshopLv3.add(starTop);
  animatables.push(starTop);

  // Breeding Pen Lv 2: floral pastel arch over the doorway + extra heart pillows
  const penLv2 = makeGroup('upgrade_pen_lv2');
  const archMat = new THREE.MeshStandardMaterial({ color: 0xffb6d9, roughness: 0.5 });
  const arch = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.14, 10, 28, Math.PI), archMat);
  arch.position.set(8.8, 0.6, -4.8);
  arch.rotation.y = Math.PI * 0.25;
  arch.castShadow = true;
  penLv2.add(arch);
  for (let i = 0; i < 7; i++) {
    const a = (i / 6) * Math.PI;
    const fl = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 8, 6),
      new THREE.MeshStandardMaterial({ color: bulbColors[i % bulbColors.length]!, roughness: 0.45 }),
    );
    const lx = Math.cos(a) * 1.78;
    const ly = 0.6 + Math.sin(a) * 1.78;
    fl.position.set(8.8 + lx * 0.707, ly, -4.8 - lx * 0.707);
    penLv2.add(fl);
  }

  // Breeding Pen Lv 3: floating pastel heart crystals orbiting above the pen
  const penLv3 = makeGroup('upgrade_pen_lv3');
  const orbitRing = new THREE.Group();
  orbitRing.position.set(12, 3.2, -8);
  orbitRing.userData.orbitCrystal = true;
  orbitRing.userData.baseY = 3.2;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const crys = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshStandardMaterial({
        color: bulbColors[i % bulbColors.length]!,
        emissive: bulbColors[i % bulbColors.length]!,
        emissiveIntensity: 0.45,
        roughness: 0.2,
      }),
    );
    crys.position.set(Math.cos(a) * 2.6, Math.sin(a * 2) * 0.25, Math.sin(a) * 2.6);
    orbitRing.add(crys);
  }
  penLv3.add(orbitRing);
  animatables.push(orbitRing);

  // Pasture Lv 2: lush pastel cotton bushes framing the Pasture
  const pastureLv2 = makeGroup('upgrade_pasture_lv2');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const px = Math.cos(a) * 4.4;
    const pz = -9.2 + Math.sin(a) * 4.4;
    const bush = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x6cd884, roughness: 0.78 }),
    );
    bush.position.set(px, 0.32, pz);
    bush.scale.y = 0.75;
    bush.castShadow = true;
    pastureLv2.add(bush);
    const bloom = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 6),
      new THREE.MeshStandardMaterial({
        color: 0xfff6ff,
        emissive: 0xffd0ee,
        emissiveIntensity: 0.25,
        roughness: 0.5,
      }),
    );
    bloom.position.set(px, 0.62, pz);
    pastureLv2.add(bloom);
  }

  // Pasture Lv 3: glowing rainbow flower lights around Pasture edge
  const pastureLv3 = makeGroup('upgrade_pasture_lv3');
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const px = Math.cos(a) * 4.8;
    const pz = -9.2 + Math.sin(a) * 4.8;
    const col = bulbColors[i % bulbColors.length]!;
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: col,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    sp.position.set(px, 0.85, pz);
    sp.scale.set(1.1, 1.1, 1);
    pastureLv3.add(sp);
  }

  // Capacity upgrades: cozy picnic cushions in the meadow!
  const capacityGroups: THREE.Group[] = [];
  const capSpots: readonly [number, number, number][] = [
    [-4.8, 1.6, 0xffb6d9],
    [4.8, 1.6, 0x90e8ff],
    [-4.6, 7.8, 0xffe884],
    [4.6, 7.8, 0xd4b6ff],
  ];
  for (let i = 0; i < capSpots.length; i++) {
    const [cx, cz, col] = capSpots[i]!;
    const cg = makeGroup(`upgrade_cap_${i + 1}`);
    const cushion = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.72, 0.16, 16),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.85 }),
    );
    cushion.position.set(cx, 0.09, cz);
    cushion.receiveShadow = true;
    cushion.castShadow = true;
    cg.add(cushion);
    capacityGroups.push(cg);
  }

  return {
    workshopLv2,
    workshopLv3,
    penLv2,
    penLv3,
    pastureLv2,
    pastureLv3,
    capacityGroups,
  };
}

// ─── World Label Sprites ────────────────────────────────

function makeWorldLabel(text: string, accent: number): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 384, 96);

  ctx.fillStyle = 'rgba(40,20,60,0.22)';
  roundRect(ctx, 28, 22, 332, 58, 20);
  ctx.fill();

  const grad = ctx.createLinearGradient(0, 16, 0, 80);
  grad.addColorStop(0, 'rgba(255,252,255,0.96)');
  grad.addColorStop(1, 'rgba(255,240,248,0.92)');
  ctx.fillStyle = grad;
  roundRect(ctx, 24, 16, 336, 58, 20);
  ctx.fill();

  const col = '#' + accent.toString(16).padStart(6, '0');
  ctx.fillStyle = col;
  roundRect(ctx, 24, 16, 12, 58, 4);
  ctx.fill();

  ctx.fillStyle = '#3a2048';
  ctx.font = 'bold 30px Fredoka, Nunito, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 200, 46);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = false;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.0, 0.75, 1);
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
