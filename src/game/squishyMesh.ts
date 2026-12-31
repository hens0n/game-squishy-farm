import * as THREE from 'three';
import { COLOR_HEX, SIZE_SCALE } from '../data/catalog';
import type { AccessoryId, ColorId, SoftnessId, Species, Squishy, WorldObstacle } from '../data/types';
import {
  getSharedHeartTexture,
  getSharedSparkleTexture,
  makeBodyTexture,
  makeOutlineTexture,
  type SquishyMood,
} from './squishyArt';

// ── Constants ──────────────────────────────────────────────────────────────

const BODY_H = 0.86;
const BODY_R = 0.54;
const FENCE_RADIUS = 22;
const FENCE_SOFT_START = 19.2;

const SPECIES_TOP_Y: Record<Species, number> = {
  blob: 0.96,
  bunny: 1.44,
  cat: 1.18,
  bear: 1.12,
  star: 1.38,
  fox: 1.24,
  owl: 1.14,
  pig: 1.04,
};

// ── Shared Resource Registry ───────────────────────────────────────────────

const sharedGeos = new Set<THREE.BufferGeometry>();
const sharedMats = new Set<THREE.Material>();
const sharedTexs = new Set<THREE.Texture>();
const earMatCache = new Map<string, THREE.MeshPhysicalMaterial>();

function regGeo<T extends THREE.BufferGeometry>(geo: T): T {
  geo.userData.shared = true;
  sharedGeos.add(geo);
  return geo;
}

function regMat<T extends THREE.Material>(mat: T): T {
  mat.userData.shared = true;
  sharedMats.add(mat);
  return mat;
}

function regTex<T extends THREE.Texture>(tex: T): T {
  tex.userData.shared = true;
  sharedTexs.add(tex);
  return tex;
}

let mochiBodyGeo: THREE.LatheGeometry | null = null;
let shadowGeo: THREE.CircleGeometry | null = null;
let glowGeo: THREE.CircleGeometry | null = null;
let unitSphereGeo: THREE.SphereGeometry | null = null;
let unitConeGeo: THREE.ConeGeometry | null = null;
let unitCylGeo: THREE.CylinderGeometry | null = null;
let crownBandGeo: THREE.TorusGeometry | null = null;
let crownTipGeo: THREE.ConeGeometry | null = null;
let smileArcGeo: THREE.TorusGeometry | null = null;
let catTailGeo: THREE.TubeGeometry | null = null;
let pigTailGeo: THREE.TubeGeometry | null = null;
let miniStarGeo: THREE.ExtrudeGeometry | null = null;

let innerPinkMat: THREE.MeshPhysicalMaterial | null = null;
let creamFluffMat: THREE.MeshPhysicalMaterial | null = null;
let darkInkMat: THREE.MeshStandardMaterial | null = null;
let owlBeakMat: THREE.MeshStandardMaterial | null = null;
let pigSnoutMat: THREE.MeshPhysicalMaterial | null = null;
let foxTipMat: THREE.MeshPhysicalMaterial | null = null;
let goldCrownMat: THREE.MeshStandardMaterial | null = null;
let pearlMat: THREE.MeshPhysicalMaterial | null = null;
let starHaloMat: THREE.MeshStandardMaterial | null = null;
let sleepZTex: THREE.CanvasTexture | null = null;

function getMochiBodyGeo(): THREE.LatheGeometry {
  if (mochiBodyGeo) return mochiBodyGeo;

  const segsY = 22;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= segsY; i++) {
    const theta = (i / segsY) * Math.PI; // 0 = bottom pole, PI = top pole
    const baseT = (1 - Math.cos(theta)) * 0.5;
    const y = BODY_H * Math.pow(baseT, 0.88);
    const bellyBoost = 1 + 0.1 * Math.sin(Math.PI * (1 - baseT)) * Math.sin(Math.PI * baseT);
    const r = Math.max(0, BODY_R * Math.pow(Math.sin(theta), 0.78) * bellyBoost);
    pts.push(new THREE.Vector2(r, y));
  }
  // Ensure poles close cleanly
  pts[0]!.x = 0;
  pts[0]!.y = 0;
  pts[segsY]!.x = 0;
  pts[segsY]!.y = BODY_H;

  const geo = new THREE.LatheGeometry(pts, 32);

  // Remap v by normalized meridian arc length so painted eyes/cheeks don't stretch
  const cumArc: number[] = [0];
  let totalArc = 0;
  for (let i = 1; i <= segsY; i++) {
    const dr = pts[i]!.x - pts[i - 1]!.x;
    const dy = pts[i]!.y - pts[i - 1]!.y;
    totalArc += Math.hypot(dr, dy);
    cumArc.push(totalArc);
  }
  const uvAttr = geo.getAttribute('uv');
  const stride = segsY + 1;
  const radialSegs = 32;
  for (let s = 0; s <= radialSegs; s++) {
    for (let j = 0; j <= segsY; j++) {
      const idx = s * stride + j;
      uvAttr.setY(idx, totalArc > 0 ? cumArc[j]! / totalArc : j / segsY);
    }
  }
  uvAttr.needsUpdate = true;

  // Rotate PI so u=0.5 (canvas center) sits on +Z (front), seam on -Z (back)
  geo.rotateY(Math.PI);
  geo.computeVertexNormals();

  mochiBodyGeo = regGeo(geo);
  return mochiBodyGeo;
}

function getShadowGeo(): THREE.CircleGeometry {
  if (!shadowGeo) shadowGeo = regGeo(new THREE.CircleGeometry(0.56, 28));
  return shadowGeo;
}

function getGlowGeo(): THREE.CircleGeometry {
  if (!glowGeo) glowGeo = regGeo(new THREE.CircleGeometry(0.68, 28));
  return glowGeo;
}

function getUnitSphereGeo(): THREE.SphereGeometry {
  if (!unitSphereGeo) unitSphereGeo = regGeo(new THREE.SphereGeometry(1, 16, 12));
  return unitSphereGeo;
}

function getUnitConeGeo(): THREE.ConeGeometry {
  if (!unitConeGeo) unitConeGeo = regGeo(new THREE.ConeGeometry(1, 1, 12));
  return unitConeGeo;
}

function getUnitCylGeo(): THREE.CylinderGeometry {
  if (!unitCylGeo) unitCylGeo = regGeo(new THREE.CylinderGeometry(1, 1, 1, 8));
  return unitCylGeo;
}

function getCrownBandGeo(): THREE.TorusGeometry {
  if (!crownBandGeo) crownBandGeo = regGeo(new THREE.TorusGeometry(0.145, 0.022, 10, 28));
  return crownBandGeo;
}

function getCrownTipGeo(): THREE.ConeGeometry {
  if (!crownTipGeo) crownTipGeo = regGeo(new THREE.ConeGeometry(0.036, 0.09, 6));
  return crownTipGeo;
}

function getSmileArcGeo(): THREE.TorusGeometry {
  if (!smileArcGeo) smileArcGeo = regGeo(new THREE.TorusGeometry(0.032, 0.008, 8, 14, Math.PI * 0.86));
  return smileArcGeo;
}

function getCatTailGeo(): THREE.TubeGeometry {
  if (!catTailGeo) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.22, -0.44),
      new THREE.Vector3(0, 0.28, -0.66),
      new THREE.Vector3(0.08, 0.5, -0.72),
      new THREE.Vector3(0.14, 0.66, -0.58),
    ]);
    catTailGeo = regGeo(new THREE.TubeGeometry(curve, 14, 0.052, 8, false));
  }
  return catTailGeo;
}

function getPigTailGeo(): THREE.TubeGeometry {
  if (!pigTailGeo) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const a = t * Math.PI * 2.4;
      const rad = 0.055;
      pts.push(new THREE.Vector3(Math.cos(a) * rad, 0.34 + t * 0.08, -0.48 - t * 0.14 + Math.sin(a) * rad));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    pigTailGeo = regGeo(new THREE.TubeGeometry(curve, 18, 0.024, 6, false));
  }
  return pigTailGeo;
}

function getMiniStarGeo(): THREE.ExtrudeGeometry {
  if (!miniStarGeo) {
    const shape = new THREE.Shape();
    const outer = 0.13;
    const inner = 0.056;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const r = i % 2 === 0 ? outer : inner;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    geo.center();
    miniStarGeo = regGeo(geo);
  }
  return miniStarGeo;
}

function getInnerPinkMat(): THREE.MeshPhysicalMaterial {
  if (!innerPinkMat) {
    innerPinkMat = regMat(
      new THREE.MeshPhysicalMaterial({ color: 0xffadc6, roughness: 0.72, sheen: 0.5, sheenRoughness: 0.7 }),
    );
  }
  return innerPinkMat;
}

function getCreamFluffMat(): THREE.MeshPhysicalMaterial {
  if (!creamFluffMat) {
    creamFluffMat = regMat(
      new THREE.MeshPhysicalMaterial({ color: 0xfff6ea, roughness: 0.78, sheen: 0.6, sheenRoughness: 0.75 }),
    );
  }
  return creamFluffMat;
}

function getDarkInkMat(): THREE.MeshStandardMaterial {
  if (!darkInkMat) {
    darkInkMat = regMat(new THREE.MeshStandardMaterial({ color: 0x341e36, roughness: 0.35, metalness: 0.05 }));
  }
  return darkInkMat;
}

function getOwlBeakMat(): THREE.MeshStandardMaterial {
  if (!owlBeakMat) {
    owlBeakMat = regMat(new THREE.MeshStandardMaterial({ color: 0xffa640, roughness: 0.42, metalness: 0.02 }));
  }
  return owlBeakMat;
}

function getPigSnoutMat(): THREE.MeshPhysicalMaterial {
  if (!pigSnoutMat) {
    pigSnoutMat = regMat(
      new THREE.MeshPhysicalMaterial({ color: 0xffa8c2, roughness: 0.46, sheen: 0.5, sheenRoughness: 0.6 }),
    );
  }
  return pigSnoutMat;
}

function getFoxTipMat(): THREE.MeshPhysicalMaterial {
  if (!foxTipMat) {
    foxTipMat = regMat(
      new THREE.MeshPhysicalMaterial({ color: 0x5c384a, roughness: 0.72, sheen: 0.45, sheenRoughness: 0.7 }),
    );
  }
  return foxTipMat;
}

function getGoldCrownMat(): THREE.MeshStandardMaterial {
  if (!goldCrownMat) {
    goldCrownMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd54a,
        metalness: 0.82,
        roughness: 0.22,
        emissive: 0xffaa18,
        emissiveIntensity: 0.22,
      }),
    );
  }
  return goldCrownMat;
}

function getPearlMat(): THREE.MeshPhysicalMaterial {
  if (!pearlMat) {
    pearlMat = regMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xfff8f2,
        roughness: 0.18,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
        iridescence: 0.5,
      }),
    );
  }
  return pearlMat;
}

function getStarHaloMat(): THREE.MeshStandardMaterial {
  if (!starHaloMat) {
    starHaloMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xffe266,
        metalness: 0.3,
        roughness: 0.25,
        emissive: 0xffc838,
        emissiveIntensity: 0.48,
      }),
    );
  }
  return starHaloMat;
}

function getSleepZTexture(): THREE.CanvasTexture {
  if (sleepZTex) return sleepZTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 64);

  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(18, 16);
  ctx.lineTo(46, 16);
  ctx.lineTo(18, 48);
  ctx.lineTo(46, 48);
  ctx.stroke();

  ctx.strokeStyle = '#7068c8';
  ctx.lineWidth = 5.5;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  sleepZTex = regTex(tex);
  return sleepZTex;
}

// ── Tactile Toy Materials ──────────────────────────────────────────────────

function makePhysicalParams(
  colorHex: number,
  softness: SoftnessId,
  isRainbow: boolean,
): THREE.MeshPhysicalMaterialParameters {
  const baseColor = new THREE.Color(isRainbow ? 0xffffff : colorHex);
  const sheenTint = new THREE.Color(isRainbow ? 0xffe6f8 : colorHex).lerp(new THREE.Color(0xffffff), 0.52);

  if (isRainbow) {
    return {
      color: 0xffffff,
      roughness: 0.3,
      metalness: 0.04,
      clearcoat: 0.6,
      clearcoatRoughness: 0.2,
      sheen: 0.85,
      sheenRoughness: 0.32,
      sheenColor: new THREE.Color(0xffb8ec),
      iridescence: 0.85,
      iridescenceIOR: 1.42,
      emissive: new THREE.Color(0xff7ec2),
      emissiveIntensity: 0.16,
    };
  }
  if (softness === 'ultra') {
    return {
      color: baseColor,
      roughness: 0.25,
      metalness: 0.02,
      clearcoat: 0.65,
      clearcoatRoughness: 0.22,
      sheen: 0.9,
      sheenRoughness: 0.34,
      sheenColor: sheenTint,
      emissive: baseColor.clone(),
      emissiveIntensity: 0.14,
    };
  }
  if (softness === 'super') {
    return {
      color: baseColor,
      roughness: 0.52,
      metalness: 0.01,
      sheen: 0.8,
      sheenRoughness: 0.48,
      sheenColor: sheenTint,
    };
  }
  // squishy: velvety matte plush
  return {
    color: baseColor,
    roughness: 0.72,
    metalness: 0.0,
    sheen: 0.55,
    sheenRoughness: 0.7,
    sheenColor: sheenTint,
  };
}

function getAccessoryMat(
  color: ColorId,
  softness: SoftnessId,
  shadeFactor = 1.0,
): THREE.MeshPhysicalMaterial {
  if (color === 'rainbow') {
    // Dedicated per-rainbow-squishy material so shimmer animates in sync
    return new THREE.MeshPhysicalMaterial(makePhysicalParams(0xffaadd, softness, true));
  }
  const key = `${color}|${softness}|${shadeFactor.toFixed(2)}`;
  const hit = earMatCache.get(key);
  if (hit) return hit;

  const hex = COLOR_HEX[color];
  const mat = new THREE.MeshPhysicalMaterial(makePhysicalParams(hex, softness, false));
  if (shadeFactor !== 1.0) {
    mat.color.multiplyScalar(shadeFactor);
  }
  earMatCache.set(key, regMat(mat));
  return mat;
}

// ── Real Multi-Point Golden Royal Crown ────────────────────────────────────

function buildCrown(hasCrownY: number): THREE.Group {
  const crown = new THREE.Group();
  crown.name = 'crown';

  const band = new THREE.Mesh(getCrownBandGeo(), getGoldCrownMat());
  band.rotation.x = Math.PI / 2;
  band.castShadow = true;
  crown.add(band);

  const tips = 5;
  const r = 0.142;
  for (let i = 0; i < tips; i++) {
    const a = (i / tips) * Math.PI * 2;
    const tip = new THREE.Mesh(getCrownTipGeo(), getGoldCrownMat());
    tip.position.set(Math.cos(a) * r, 0.056, Math.sin(a) * r);
    tip.rotation.z = -Math.cos(a) * 0.16;
    tip.rotation.x = Math.sin(a) * 0.16;
    tip.castShadow = true;
    crown.add(tip);

    const pearl = new THREE.Mesh(getUnitSphereGeo(), getPearlMat());
    pearl.scale.setScalar(0.022);
    pearl.position.set(Math.cos(a) * (r + 0.012), 0.105, Math.sin(a) * (r + 0.012));
    crown.add(pearl);
  }

  crown.position.y = hasCrownY;
  return crown;
}

// ── Nameplate Label (Compact, Translucent, Distance-Faded) ─────────────────

function renderLabelCanvas(name: string, accent: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 56;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 56);

  const text = name.slice(0, 14);
  ctx.font = 'bold 22px Fredoka, Nunito, system-ui, sans-serif';
  const tw = Math.min(196, Math.max(72, ctx.measureText(text).width + 44));
  const x = (256 - tw) * 0.5;
  const y = 10;
  const h = 36;
  const r = 18;

  // Soft translucent rounded pill
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + tw, y, x + tw, y + h, r);
  ctx.arcTo(x + tw, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + tw, y, r);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 250, 254, 0.80)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(110, 66, 98, 0.24)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Tiny color dot on left
  ctx.fillStyle = '#' + accent.toString(16).padStart(6, '0');
  ctx.beginPath();
  ctx.arc(x + 16, y + h * 0.5, 5.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#3a2038';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + tw * 0.5 + 6, y + h * 0.5 + 1);
  return c;
}

function makeNameSprite(name: string, accent: number): THREE.Sprite {
  const c = renderLabelCanvas(name, accent);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    opacity: 0.9,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.55, 0.34, 1);
  sprite.renderOrder = 10;
  return sprite;
}

// ── Cached Per-Squishy Runtime State ───────────────────────────────────────

interface SquishyMeshState {
  squishyId: string;
  species: Species;
  color: ColorId;
  pattern: Squishy['traits']['pattern'];
  softness: SoftnessId;
  isRainbow: boolean;
  scale: number;
  baseColorHex: number;
  baseEmissiveIntensity: number;
  hasCrown: boolean;
  labelBaseY: number;

  // Cached child references (no getObjectByName every frame!)
  bodyPivot: THREE.Group;
  bodyMesh: THREE.Mesh;
  bodyMat: THREE.MeshPhysicalMaterial;
  rainbowEarMats: THREE.MeshPhysicalMaterial[];
  shadowMesh: THREE.Mesh;
  shadowMat: THREE.MeshBasicMaterial;
  glowMesh: THREE.Mesh;
  glowMat: THREE.MeshBasicMaterial;
  tailPivot: THREE.Object3D | null;
  starHalo: THREE.Object3D | null;
  crown: THREE.Group | null;
  accessoryGroup: THREE.Group | null;
  accessory: AccessoryId;
  orbit: THREE.Group | null;
  petHearts: THREE.Sprite[];
  sleepZs: THREE.Sprite[];
  label: THREE.Sprite;

  // Animation & AI state
  bobPhase: number;
  walkPhase: number;
  wanderAngle: number;
  wanderTimer: number;
  idleTimer: number;
  yaw: number;
  currentMood: SquishyMood;
  nextBlinkAt: number;
  blinkTimer: number;

  // Whistle recall & social buddy timers
  callTimer: number;
  callTargetX: number;
  callTargetZ: number;
  socialCooldown: number;

  // Pet spring state
  petTimer: number;
  petScaleY: number;
  petScaleXZ: number;
  petVelY: number;
  petBurstTimer: number;

  // Night sleep blend (0 = awake, 1 = curled asleep)
  sleepBlend: number;
}

// ── Species 3D Features Builder ────────────────────────────────────────────

function addSpeciesFeatures(
  pivot: THREE.Group,
  species: Species,
  color: ColorId,
  softness: SoftnessId,
  hasCrown: boolean,
): {
  tailPivot: THREE.Object3D | null;
  starHalo: THREE.Object3D | null;
  rainbowEarMats: THREE.MeshPhysicalMaterial[];
} {
  const rainbowEarMats: THREE.MeshPhysicalMaterial[] = [];
  const makeMat = (shade = 1.0): THREE.MeshPhysicalMaterial => {
    const m = getAccessoryMat(color, softness, shade);
    if (color === 'rainbow') rainbowEarMats.push(m);
    return m;
  };
  const earMat = makeMat(1.0);
  const shadeMat = makeMat(0.92);
  let tailPivot: THREE.Object3D | null = null;
  let starHalo: THREE.Object3D | null = null;

  if (species === 'blob') {
    // Cute rounded bao top pleat knot swirl
    const knot = new THREE.Mesh(getUnitSphereGeo(), shadeMat);
    knot.scale.set(0.11, 0.068, 0.11);
    knot.position.set(0, BODY_H - 0.01, 0);
    knot.castShadow = true;
    pivot.add(knot);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const lobe = new THREE.Mesh(getUnitSphereGeo(), earMat);
      lobe.scale.set(0.055, 0.042, 0.075);
      lobe.position.set(Math.cos(a) * 0.06, BODY_H - 0.025, Math.sin(a) * 0.06);
      lobe.rotation.y = -a;
      pivot.add(lobe);
    }
    return { tailPivot, starHalo, rainbowEarMats };
  }

  if (species === 'bunny') {
    // Tall floppy rounded ears with pink inner cushions
    for (const side of [-1, 1]) {
      const earGroup = new THREE.Group();
      earGroup.position.set(side * 0.21, BODY_H - 0.06, -0.02);
      earGroup.rotation.z = -side * 0.2;
      earGroup.rotation.x = -0.14;

      const outer = new THREE.Mesh(getUnitSphereGeo(), earMat);
      outer.scale.set(0.115, 0.34, 0.075);
      outer.position.y = 0.25;
      outer.castShadow = true;
      earGroup.add(outer);

      const inner = new THREE.Mesh(getUnitSphereGeo(), getInnerPinkMat());
      inner.scale.set(0.062, 0.23, 0.032);
      inner.position.set(0, 0.24, 0.055);
      earGroup.add(inner);

      pivot.add(earGroup);
    }
    // Cotton puff tail
    tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.24, -0.49);
    const puff = new THREE.Mesh(getUnitSphereGeo(), getCreamFluffMat());
    puff.scale.setScalar(0.14);
    puff.castShadow = true;
    tailPivot.add(puff);
    pivot.add(tailPivot);
    return { tailPivot, starHalo, rainbowEarMats };
  }

  if (species === 'cat') {
    // Perky triangular ears with pink insides
    for (const side of [-1, 1]) {
      const earGroup = new THREE.Group();
      earGroup.position.set(side * 0.27, BODY_H - 0.14, 0.02);
      earGroup.rotation.z = -side * 0.34;
      earGroup.rotation.x = 0.1;

      const outer = new THREE.Mesh(getUnitConeGeo(), earMat);
      outer.scale.set(0.155, 0.34, 0.11);
      outer.position.y = 0.14;
      outer.castShadow = true;
      earGroup.add(outer);

      const inner = new THREE.Mesh(getUnitConeGeo(), getInnerPinkMat());
      inner.scale.set(0.088, 0.22, 0.045);
      inner.position.set(0, 0.11, 0.06);
      earGroup.add(inner);

      pivot.add(earGroup);
    }
    // Side whiskers cleanly outward beyond the blush cheeks
    for (const side of [-1, 1]) {
      for (const [dy, tiltZ, tiltY] of [
        [0.035, 0.18, -0.15],
        [0.0, 0.0, -0.18],
        [-0.035, -0.18, -0.15],
      ] as const) {
        const w = new THREE.Mesh(getUnitCylGeo(), getDarkInkMat());
        w.scale.set(0.008, 0.22, 0.008);
        w.rotation.z = Math.PI * 0.5 + side * tiltZ;
        w.rotation.y = side * tiltY;
        w.position.set(side * 0.49, 0.4 + dy, 0.24);
        pivot.add(w);
      }
    }
    // Curled bouncy tail
    tailPivot = new THREE.Group();
    const tail = new THREE.Mesh(getCatTailGeo(), shadeMat);
    tail.castShadow = true;
    tailPivot.add(tail);
    pivot.add(tailPivot);
    return { tailPivot, starHalo, rainbowEarMats };
  }

  if (species === 'bear') {
    // Round chubby ears with inner cushions
    for (const side of [-1, 1]) {
      const ear = new THREE.Group();
      ear.position.set(side * 0.31, BODY_H - 0.14, 0.0);

      const outer = new THREE.Mesh(getUnitSphereGeo(), earMat);
      outer.scale.set(0.16, 0.16, 0.105);
      outer.castShadow = true;
      ear.add(outer);

      const inner = new THREE.Mesh(getUnitSphereGeo(), getInnerPinkMat());
      inner.scale.set(0.09, 0.09, 0.045);
      inner.position.set(0, 0, 0.072);
      ear.add(inner);

      pivot.add(ear);
    }
    // Raised 3D cream muzzle + tiny glossy nose + cute smile arc sitting right on muzzle!
    const muzzle = new THREE.Mesh(getUnitSphereGeo(), getCreamFluffMat());
    muzzle.scale.set(0.15, 0.112, 0.088);
    muzzle.position.set(0, 0.34, 0.49);
    muzzle.castShadow = true;
    pivot.add(muzzle);

    const nose = new THREE.Mesh(getUnitSphereGeo(), getDarkInkMat());
    nose.scale.set(0.04, 0.028, 0.028);
    nose.position.set(0, 0.39, 0.568);
    pivot.add(nose);

    // Dual cute cat-smile arcs on top of the cream muzzle
    for (const side of [-1, 1]) {
      const smile = new THREE.Mesh(getSmileArcGeo(), getDarkInkMat());
      smile.position.set(side * 0.029, 0.352, 0.564);
      smile.rotation.z = Math.PI * 1.07;
      pivot.add(smile);
    }

    // Chubby bob tail
    tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.22, -0.49);
    const bob = new THREE.Mesh(getUnitSphereGeo(), shadeMat);
    bob.scale.setScalar(0.11);
    bob.castShadow = true;
    tailPivot.add(bob);
    pivot.add(tailPivot);
    return { tailPivot, starHalo, rainbowEarMats };
  }

  if (species === 'star') {
    // Plump soft side star tips
    for (const side of [-1, 1]) {
      const point = new THREE.Mesh(getUnitSphereGeo(), earMat);
      point.scale.set(0.16, 0.12, 0.13);
      point.position.set(side * 0.52, 0.46, 0.0);
      point.rotation.z = side * 0.18;
      point.castShadow = true;
      pivot.add(point);
    }
    // Floating golden mini-star halo bobbing gently above head!
    const halo = new THREE.Group();
    halo.position.set(0, hasCrown ? 1.24 : 1.12, 0);
    const starMesh = new THREE.Mesh(getMiniStarGeo(), getStarHaloMat());
    halo.add(starMesh);
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: getSharedSparkleTexture(),
          transparent: true,
          depthWrite: false,
          opacity: 0.9,
        }),
      );
      const a = (i / 3) * Math.PI * 2;
      sp.position.set(Math.cos(a) * 0.22, Math.sin(a * 2) * 0.04, Math.sin(a) * 0.22);
      sp.scale.setScalar(0.16);
      halo.add(sp);
    }
    starHalo = halo;
    pivot.add(halo);
    return { tailPivot, starHalo, rainbowEarMats };
  }

  if (species === 'fox') {
    // Big pointed ears with white inner fluff & dark tips
    for (const side of [-1, 1]) {
      const earGroup = new THREE.Group();
      earGroup.position.set(side * 0.28, BODY_H - 0.14, 0.01);
      earGroup.rotation.z = -side * 0.36;
      earGroup.rotation.x = 0.08;

      const outer = new THREE.Mesh(getUnitConeGeo(), earMat);
      outer.scale.set(0.165, 0.42, 0.12);
      outer.position.y = 0.18;
      outer.castShadow = true;
      earGroup.add(outer);

      const tip = new THREE.Mesh(getUnitConeGeo(), getFoxTipMat());
      tip.scale.set(0.085, 0.16, 0.068);
      tip.position.y = 0.33;
      earGroup.add(tip);

      const inner = new THREE.Mesh(getUnitConeGeo(), getCreamFluffMat());
      inner.scale.set(0.095, 0.26, 0.045);
      inner.position.set(0, 0.13, 0.065);
      earGroup.add(inner);

      pivot.add(earGroup);
    }
    // Cute cream cheek tufts
    for (const side of [-1, 1]) {
      const tuft = new THREE.Mesh(getUnitSphereGeo(), getCreamFluffMat());
      tuft.scale.set(0.14, 0.085, 0.095);
      tuft.position.set(side * 0.47, 0.36, 0.18);
      tuft.rotation.z = side * 0.22;
      pivot.add(tuft);
    }
    // Tiny glossy 3D button nose (painted smile sits cleanly below it)
    const nose = new THREE.Mesh(getUnitSphereGeo(), getDarkInkMat());
    nose.scale.set(0.036, 0.025, 0.026);
    nose.position.set(0, 0.44, 0.545);
    pivot.add(nose);

    // Fluffy white-tipped tail
    tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.22, -0.45);
    const tailBody = new THREE.Mesh(getUnitSphereGeo(), earMat);
    tailBody.scale.set(0.15, 0.16, 0.28);
    tailBody.position.set(0, 0.08, -0.18);
    tailBody.rotation.x = 0.36;
    tailBody.castShadow = true;
    tailPivot.add(tailBody);

    const tailTip = new THREE.Mesh(getUnitSphereGeo(), getCreamFluffMat());
    tailTip.scale.set(0.115, 0.11, 0.135);
    tailTip.position.set(0, 0.18, -0.38);
    tailPivot.add(tailTip);
    pivot.add(tailPivot);
    return { tailPivot, starHalo, rainbowEarMats };
  }

  if (species === 'owl') {
    // Rounded soft feather tufts
    for (const side of [-1, 1]) {
      const tuft = new THREE.Mesh(getUnitSphereGeo(), shadeMat);
      tuft.scale.set(0.095, 0.18, 0.085);
      tuft.position.set(side * 0.25, BODY_H - 0.05, 0.02);
      tuft.rotation.z = -side * 0.42;
      tuft.castShadow = true;
      pivot.add(tuft);

      // Plump cute side wings
      const wing = new THREE.Mesh(getUnitSphereGeo(), shadeMat);
      wing.scale.set(0.11, 0.24, 0.19);
      wing.position.set(side * 0.51, 0.38, -0.02);
      wing.rotation.z = side * 0.22;
      wing.castShadow = true;
      pivot.add(wing);
    }
    // Bright orange 3D beak (pointing softly forward & slightly down)
    const beak = new THREE.Mesh(getUnitConeGeo(), getOwlBeakMat());
    beak.scale.set(0.072, 0.125, 0.068);
    beak.position.set(0, 0.41, 0.56);
    beak.rotation.x = Math.PI * 0.58;
    beak.castShadow = true;
    pivot.add(beak);
    return { tailPivot, starHalo, rainbowEarMats };
  }

  // pig
  for (const side of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(side * 0.31, BODY_H - 0.16, 0.04);
    ear.rotation.z = -side * 0.62;
    ear.rotation.x = 0.25;

    const outer = new THREE.Mesh(getUnitSphereGeo(), earMat);
    outer.scale.set(0.12, 0.145, 0.07);
    outer.castShadow = true;
    ear.add(outer);

    const inner = new THREE.Mesh(getUnitSphereGeo(), getInnerPinkMat());
    inner.scale.set(0.07, 0.09, 0.036);
    inner.position.z = 0.048;
    ear.add(inner);

    pivot.add(ear);
  }
  // Projecting pink 3D snout with cute dark nostrils
  const snout = new THREE.Mesh(getUnitSphereGeo(), getPigSnoutMat());
  snout.scale.set(0.135, 0.092, 0.08);
  snout.position.set(0, 0.38, 0.515);
  snout.castShadow = true;
  pivot.add(snout);

  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(getUnitSphereGeo(), getDarkInkMat());
    nostril.scale.set(0.02, 0.028, 0.018);
    nostril.position.set(side * 0.048, 0.382, 0.584);
    pivot.add(nostril);
  }
  // Curly spiral tail!
  tailPivot = new THREE.Group();
  const pigTail = new THREE.Mesh(getPigTailGeo(), shadeMat);
  pigTail.castShadow = true;
  tailPivot.add(pigTail);
  pivot.add(tailPivot);

  return { tailPivot, starHalo, rainbowEarMats };
}

// ── 3D Dress-Up Accessories ────────────────────────────────────────────────

function buildAccessoryMesh(accessory: AccessoryId, hasCrown: boolean): THREE.Group | null {
  if (!accessory || accessory === 'none') return null;
  const g = new THREE.Group();
  g.name = 'accessory';
  const topY = BODY_H + (hasCrown ? 0.08 : 0);

  if (accessory === 'sprout') {
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x4db854, roughness: 0.6 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x76e874, roughness: 0.5 });
    const stem = new THREE.Mesh(getUnitCylGeo(), stemMat);
    stem.scale.set(0.022, 0.22, 0.022);
    stem.position.set(0, topY + 0.09, 0);
    g.add(stem);
    for (const side of [-1, 1]) {
      const leaf = new THREE.Mesh(getUnitSphereGeo(), leafMat);
      leaf.scale.set(0.11, 0.045, 0.065);
      leaf.position.set(side * 0.095, topY + 0.2, 0);
      leaf.rotation.z = side * 0.42;
      g.add(leaf);
    }
  } else if (accessory === 'bow') {
    const bowMat = new THREE.MeshPhysicalMaterial({ color: 0xff6eb4, roughness: 0.42, sheen: 0.6 });
    const knotMat = new THREE.MeshPhysicalMaterial({ color: 0xffa6d4, roughness: 0.35 });
    const bow = new THREE.Group();
    bow.position.set(0.22, BODY_H - 0.06, 0.14);
    bow.rotation.set(0.12, 0.3, -0.35);
    for (const side of [-1, 1]) {
      const loop = new THREE.Mesh(getUnitSphereGeo(), bowMat);
      loop.scale.set(0.11, 0.075, 0.05);
      loop.position.set(side * 0.1, 0, 0);
      bow.add(loop);
    }
    const knot = new THREE.Mesh(getUnitSphereGeo(), knotMat);
    knot.scale.setScalar(0.048);
    bow.add(knot);
    g.add(bow);
  } else if (accessory === 'glasses') {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x341e36, roughness: 0.3, metalness: 0.2 });
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: 0xffe266,
      transparent: true,
      opacity: 0.62,
      roughness: 0.15,
      clearcoat: 0.9,
    });
    const ringGeo = new THREE.TorusGeometry(0.105, 0.016, 8, 20);
    for (const side of [-1, 1]) {
      const frame = new THREE.Mesh(ringGeo, frameMat);
      frame.position.set(side * 0.175, 0.5, 0.495);
      frame.rotation.y = side * 0.24;
      g.add(frame);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.095, 16), lensMat);
      lens.position.set(side * 0.175, 0.5, 0.498);
      lens.rotation.y = side * 0.24;
      g.add(lens);
    }
    const bridge = new THREE.Mesh(getUnitCylGeo(), frameMat);
    bridge.scale.set(0.014, 0.14, 0.014);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.5, 0.52);
    g.add(bridge);
  } else if (accessory === 'flower') {
    const cols = [0xff8ec8, 0xffe866, 0x8ef2cf, 0x84d0ff, 0xcfb0ff, 0xffb88c];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const fl = new THREE.Mesh(
        getUnitSphereGeo(),
        new THREE.MeshStandardMaterial({ color: cols[i % cols.length]!, roughness: 0.45 }),
      );
      fl.scale.set(0.085, 0.06, 0.085);
      fl.position.set(Math.cos(a) * 0.26, BODY_H - 0.05, Math.sin(a) * 0.26);
      g.add(fl);
      const c = new THREE.Mesh(getUnitSphereGeo(), getGoldCrownMat());
      c.scale.setScalar(0.032);
      c.position.set(Math.cos(a) * 0.26, BODY_H - 0.01, Math.sin(a) * 0.26);
      g.add(c);
    }
  } else if (accessory === 'scarf') {
    const scarfMat = new THREE.MeshPhysicalMaterial({ color: 0xff6d8c, roughness: 0.72, sheen: 0.6 });
    const stripeMat = new THREE.MeshPhysicalMaterial({ color: 0xffe87a, roughness: 0.68 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.072, 10, 28), scarfMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.21, 0);
    g.add(ring);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.22, 0.06), scarfMat);
    tail.position.set(0.32, 0.14, 0.36);
    tail.rotation.set(-0.22, 0.45, -0.18);
    g.add(tail);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.04, 0.065), stripeMat);
    stripe.position.set(0.32, 0.09, 0.37);
    stripe.rotation.set(-0.22, 0.45, -0.18);
    g.add(stripe);
  } else if (accessory === 'wizard') {
    const hatMat = new THREE.MeshPhysicalMaterial({ color: 0x6c4ce0, roughness: 0.55, sheen: 0.65 });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.035, 22), hatMat);
    brim.position.set(0, topY + 0.01, 0);
    brim.castShadow = true;
    g.add(brim);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.46, 16), hatMat);
    cone.position.set(0.02, topY + 0.23, -0.02);
    cone.rotation.z = -0.14;
    cone.castShadow = true;
    g.add(cone);
    const star = new THREE.Mesh(getMiniStarGeo(), getGoldCrownMat());
    star.scale.setScalar(0.55);
    star.position.set(0, topY + 0.2, 0.17);
    g.add(star);
  }
  return g;
}

function disposeAccessoryGroup(group: THREE.Group): void {
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (!child.geometry.userData?.shared) child.geometry.dispose();
      const mat = child.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => {
          if (!m.userData?.shared) m.dispose();
        });
      } else if (mat && !mat.userData?.shared) {
        mat.dispose();
      }
    }
  });
}

// ── Public API ─────────────────────────────────────────────────────────────

export function buildSquishyMesh(squishy: Squishy): THREE.Group {
  const { species, color, pattern, size, softness } = squishy.traits;
  const scale = SIZE_SCALE[size];
  const colorHex = COLOR_HEX[color];
  const isRainbow = color === 'rainbow';
  const isSparkle = pattern === 'sparkle';
  const hasCrown = isRainbow || softness === 'ultra';

  const group = new THREE.Group();
  group.name = squishy.id;
  group.userData.squishyId = squishy.id;

  // 1. Soft subtle contact shadow planted strictly at y = 0.025
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x1c1026,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(getShadowGeo(), shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.025;
  shadowMesh.scale.set(scale * 1.05, scale * 0.94, 1);
  group.add(shadowMesh);

  // 2. Gentle ground accent glow for rare/ultra/rainbow squishies
  const glowOpacity = isRainbow || isSparkle ? 0.38 : softness === 'ultra' ? 0.26 : 0.14;
  const glowMat = new THREE.MeshBasicMaterial({
    map: makeOutlineTexture(isRainbow ? 0xffaadd : colorHex),
    transparent: true,
    opacity: glowOpacity,
    depthWrite: false,
  });
  const glowMesh = new THREE.Mesh(getGlowGeo(), glowMat);
  glowMesh.rotation.x = -Math.PI / 2;
  glowMesh.position.y = 0.02;
  glowMesh.scale.setScalar(scale * 1.15);
  group.add(glowMesh);

  // 3. Body pivot anchored flush at y = 0 (scaling squishes flat AGAINST the ground!)
  const bodyPivot = new THREE.Group();
  bodyPivot.scale.setScalar(scale);
  group.add(bodyPivot);

  const physParams = makePhysicalParams(colorHex, softness, isRainbow);
  // Texture carries the painted color & pattern, so keep material color pure white
  physParams.color = 0xffffff;
  physParams.map = makeBodyTexture(species, color, pattern, 'normal');
  const bodyMat = new THREE.MeshPhysicalMaterial(physParams);
  const baseEmissiveIntensity = bodyMat.emissiveIntensity ?? 0;

  const bodyMesh = new THREE.Mesh(getMochiBodyGeo(), bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.userData.squishyId = squishy.id;
  bodyPivot.add(bodyMesh);

  const { tailPivot, starHalo, rainbowEarMats } = addSpeciesFeatures(
    bodyPivot,
    species,
    color,
    softness,
    hasCrown,
  );

  // Real multi-point golden royal crown for rainbow & ultra!
  let crown: THREE.Group | null = null;
  if (hasCrown) {
    crown = buildCrown(BODY_H - 0.025);
    bodyPivot.add(crown);
  }

  // Optional 3D dress-up accessory!
  const accessory: AccessoryId = squishy.accessory ?? 'none';
  const accessoryGroup = buildAccessoryMesh(accessory, hasCrown);
  if (accessoryGroup) {
    bodyPivot.add(accessoryGroup);
  }

  // 4. Gentle orbiting vector sparkles ONLY on sparkle & rainbow!
  let orbit: THREE.Group | null = null;
  if (isSparkle || isRainbow) {
    orbit = new THREE.Group();
    const n = isSparkle && isRainbow ? 6 : 4;
    for (let i = 0; i < n; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: getSharedSparkleTexture(),
          transparent: true,
          depthWrite: false,
          opacity: 0.9,
        }),
      );
      const a = (i / n) * Math.PI * 2;
      const r = 0.72 * scale;
      sp.position.set(Math.cos(a) * r, (0.52 + Math.sin(a * 2) * 0.16) * scale, Math.sin(a) * r);
      sp.scale.setScalar((0.18 + (i % 2) * 0.05) * scale);
      orbit.add(sp);
    }
    group.add(orbit);
  }

  // 5. Pet heart burst sprites (hidden until triggerSquishyPet is called)
  const petHearts: THREE.Sprite[] = [];
  for (let i = 0; i < 4; i++) {
    const hs = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getSharedHeartTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0,
      }),
    );
    hs.visible = false;
    hs.scale.setScalar(0.24 * scale);
    group.add(hs);
    petHearts.push(hs);
  }

  // 6. Night sleeping floating vector 'Z' sprites (hidden while awake)
  const sleepZs: THREE.Sprite[] = [];
  for (let i = 0; i < 2; i++) {
    const zs = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getSleepZTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0,
      }),
    );
    zs.visible = false;
    zs.scale.setScalar(0.24 * scale);
    group.add(zs);
    sleepZs.push(zs);
  }

  // 7. Compact translucent nameplate cleanly ABOVE crown
  const topY = SPECIES_TOP_Y[species] + (hasCrown ? 0.18 : 0);
  const labelBaseY = (topY + 0.34) * scale;
  const label = makeNameSprite(squishy.name, isRainbow ? 0xff8ec8 : colorHex);
  label.position.y = labelBaseY;
  group.add(label);

  group.position.set(squishy.x, 0, squishy.z);
  const initialYaw = Math.random() * Math.PI * 2;
  bodyPivot.rotation.y = initialYaw;

  const state: SquishyMeshState = {
    squishyId: squishy.id,
    species,
    color,
    pattern,
    softness,
    isRainbow,
    scale,
    baseColorHex: isRainbow ? 0xff8ec8 : colorHex,
    baseEmissiveIntensity,
    hasCrown,
    labelBaseY,

    bodyPivot,
    bodyMesh,
    bodyMat,
    rainbowEarMats,
    shadowMesh,
    shadowMat,
    glowMesh,
    glowMat,
    tailPivot,
    starHalo,
    crown,
    accessoryGroup,
    accessory,
    orbit,
    petHearts,
    sleepZs,
    label,

    bobPhase: Math.random() * Math.PI * 2,
    walkPhase: Math.random() * Math.PI * 2,
    wanderAngle: Math.random() * Math.PI * 2,
    wanderTimer: 1 + Math.random() * 3,
    idleTimer: 0,
    yaw: initialYaw,
    currentMood: 'normal',
    nextBlinkAt: 2.5 + Math.random() * 2.5,
    blinkTimer: 0,

    callTimer: 0,
    callTargetX: 0,
    callTargetZ: 0,
    socialCooldown: 3 + Math.random() * 5,

    petTimer: 0,
    petScaleY: 1,
    petScaleXZ: 1,
    petVelY: 0,
    petBurstTimer: 0,

    sleepBlend: 0,
  };
  group.userData.state = state;

  return group;
}

export function triggerSquishyPet(mesh: THREE.Group): void {
  const st = mesh.userData.state as SquishyMeshState | undefined;
  if (!st) return;

  // Damped spring squish impulse anchored cleanly at ground y = 0!
  st.petScaleY = 0.62;
  st.petScaleXZ = 1.28;
  st.petVelY = 0;
  st.petTimer = 1.65;
  st.petBurstTimer = 1.2;

  // Switch immediately to joyful ^ ^ happy face!
  if (st.currentMood !== 'happy') {
    st.currentMood = 'happy';
    st.bodyMat.map = makeBodyTexture(st.species, st.color, st.pattern, 'happy');
    st.bodyMat.needsUpdate = false;
  }
}

export function updateSquishyLabel(mesh: THREE.Group, name: string): void {
  const st = mesh.userData.state as SquishyMeshState | undefined;
  if (!st) return;
  const mat = st.label.material as THREE.SpriteMaterial;
  const oldMap = mat.map;
  const tex = new THREE.CanvasTexture(renderLabelCanvas(name, st.baseColorHex));
  tex.colorSpace = THREE.SRGBColorSpace;
  mat.map = tex;
  mat.needsUpdate = true;
  oldMap?.dispose();
}

function wrapAngleDiff(diff: number): number {
  let d = diff;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

const tempColor = new THREE.Color();
const tempEmissive = new THREE.Color();

export function updateSquishyAccessory(mesh: THREE.Group, accessory: AccessoryId): void {
  const st = mesh.userData.state as SquishyMeshState | undefined;
  if (!st || st.accessory === accessory) return;
  if (st.accessoryGroup) {
    st.bodyPivot.remove(st.accessoryGroup);
    disposeAccessoryGroup(st.accessoryGroup);
    st.accessoryGroup = null;
  }
  st.accessory = accessory;
  const next = buildAccessoryMesh(accessory, st.hasCrown);
  if (next) {
    st.bodyPivot.add(next);
    st.accessoryGroup = next;
  }
}

export function triggerSquishyCall(mesh: THREE.Group, targetX: number, targetZ: number): void {
  const st = mesh.userData.state as SquishyMeshState | undefined;
  if (!st) return;
  st.callTimer = 5.5;
  st.callTargetX = targetX;
  st.callTargetZ = targetZ;
  st.idleTimer = 0;
  st.petScaleY = 1.24;
  st.petScaleXZ = 0.88;
  st.petVelY = 1.2;
}

export interface SquishyUpdateExtras {
  treatPos?: THREE.Vector3 | null;
  parentPos?: THREE.Vector3 | null;
  neighborPos?: THREE.Vector3 | null;
  carriedPos?: THREE.Vector3 | null;
  carriedYaw?: number;
}

export function updateSquishyMesh(
  mesh: THREE.Group,
  squishy: Squishy,
  dt: number,
  time: number,
  playerPos: THREE.Vector3,
  camera: THREE.Camera,
  nightFactor = 0,
  obstacles?: WorldObstacle[],
  extras?: SquishyUpdateExtras,
): void {
  const st = mesh.userData.state as SquishyMeshState | undefined;
  if (!st) return;

  const safeDt = Math.min(dt, 0.05);
  const scale = st.scale;
  const happiness = squishy.happiness;

  // Special Hat-Ride Carried Mode!
  if (extras?.carriedPos) {
    mesh.position.copy(extras.carriedPos);
    st.shadowMesh.visible = false;
    st.glowMesh.visible = false;
    st.label.visible = false;
    if (st.orbit) st.orbit.visible = false;
    const rideScale = scale * 0.62;
    const breath = Math.sin(time * 3.4 + st.bobPhase);
    st.bodyPivot.position.y = 0;
    st.bodyPivot.scale.set(
      rideScale * (1 - breath * 0.04),
      rideScale * (1 + breath * 0.06),
      rideScale * (1 - breath * 0.04),
    );
    st.bodyPivot.rotation.set(0, extras.carriedYaw ?? st.yaw, Math.sin(time * 2.2) * 0.06);
    if (st.currentMood !== 'happy') {
      st.currentMood = 'happy';
      st.bodyMat.map = makeBodyTexture(st.species, st.color, st.pattern, 'happy');
    }
    return;
  } else if (!st.shadowMesh.visible) {
    st.shadowMesh.visible = true;
    st.glowMesh.visible = true;
    if (st.orbit) st.orbit.visible = true;
    mesh.position.y = 0;
  }

  const sleeping = nightFactor > 0.65 && st.petTimer <= 0 && st.callTimer <= 0;

  // Smooth sleep blend
  st.sleepBlend = THREE.MathUtils.lerp(st.sleepBlend, sleeping ? 1 : 0, Math.min(1, safeDt * 3.5));

  // Softness determines bounce & plush wobble
  const bounceAmp = st.softness === 'ultra' ? 1.28 : st.softness === 'super' ? 1.08 : 0.88;
  const springK = st.softness === 'ultra' ? 150 : st.softness === 'super' ? 132 : 112;
  const springDamp = st.softness === 'ultra' ? 7.5 : st.softness === 'super' ? 9.0 : 10.5;

  // ── 1. Wander, Whistle Recall, Treat Attraction & Herd AI ───────────────
  let moving = false;
  let vx = 0;
  let vz = 0;
  let moveSpeedBoost = 1.0;

  if (st.callTimer > 0) {
    st.callTimer = Math.max(0, st.callTimer - safeDt);
  }
  if (st.socialCooldown > 0) {
    st.socialCooldown = Math.max(0, st.socialCooldown - safeDt);
  }

  if (!sleeping && st.petTimer <= 0.4) {
    const treatPos = extras?.treatPos;
    const treatDist = treatPos
      ? Math.hypot(treatPos.x - mesh.position.x, treatPos.z - mesh.position.z)
      : 999;

    if (treatPos && treatDist < 12) {
      // Hop excitedly toward tossed treat!
      st.idleTimer = 0;
      st.wanderAngle = Math.atan2(treatPos.x - mesh.position.x, treatPos.z - mesh.position.z);
      moveSpeedBoost = 1.75;
    } else if (st.callTimer > 0) {
      // Called by farmer whistle!
      const dx = playerPos.x - mesh.position.x;
      const dz = playerPos.z - mesh.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 2.2) {
        st.idleTimer = 0;
        st.wanderAngle = Math.atan2(dx, dz);
        moveSpeedBoost = 1.85;
      } else {
        st.callTimer = 0;
        st.idleTimer = 1.4;
        st.petTimer = Math.max(st.petTimer, 0.8);
      }
    } else if (st.idleTimer > 0) {
      st.idleTimer -= safeDt;
    } else {
      // Cozy neighbor cuddle pause!
      if (extras?.neighborPos && st.socialCooldown <= 0) {
        const nd = Math.hypot(
          extras.neighborPos.x - mesh.position.x,
          extras.neighborPos.z - mesh.position.z,
        );
        if (nd > 0.7 && nd < 2.0 && Math.random() < 0.08) {
          st.idleTimer = 1.5;
          st.petTimer = Math.max(st.petTimer, 1.1);
          st.petBurstTimer = Math.max(st.petBurstTimer, 0.9);
          st.socialCooldown = 12 + Math.random() * 10;
          st.yaw = Math.atan2(
            extras.neighborPos.x - mesh.position.x,
            extras.neighborPos.z - mesh.position.z,
          );
        }
      }

      st.wanderTimer -= safeDt;
      if (st.wanderTimer <= 0) {
        if (extras?.parentPos && Math.random() < 0.42) {
          // Baby squishy trots toward its parent!
          const dx = extras.parentPos.x - mesh.position.x;
          const dz = extras.parentPos.z - mesh.position.z;
          if (Math.hypot(dx, dz) > 2.2) {
            st.wanderAngle = Math.atan2(dx, dz);
            st.wanderTimer = 1.6 + Math.random() * 1.6;
          } else {
            st.idleTimer = 1.2 + Math.random() * 1.5;
            st.wanderTimer = 0.4;
          }
        } else if (happiness >= 75 && Math.random() < 0.35) {
          const dx = playerPos.x - mesh.position.x;
          const dz = playerPos.z - mesh.position.z;
          st.wanderAngle = Math.atan2(dx, dz); // +Z forward convention
          st.wanderTimer = 1.4 + Math.random() * 1.4;
        } else if (Math.random() < 0.38 || happiness < 40) {
          st.idleTimer = happiness < 40 ? 1.8 + Math.random() * 2.2 : 0.9 + Math.random() * 2.0;
          st.wanderTimer = 0.2;
        } else {
          st.wanderAngle = Math.random() * Math.PI * 2;
          st.wanderTimer = 1.6 + Math.random() * 3.4;
        }
      }
    }

    if (st.idleTimer <= 0) {
      moving = true;
      const speedMul = (happiness < 40 ? 0.45 : happiness >= 85 ? 1.15 : 1.0) * moveSpeedBoost;
      const speed = 0.68 * speedMul;
      vx = Math.sin(st.wanderAngle) * speed;
      vz = Math.cos(st.wanderAngle) * speed;

      // Soft obstacle avoidance (buildings, pond, props)
      if (obstacles && obstacles.length > 0) {
        const bodyPad = 0.72 * scale;
        let steerX = 0;
        let steerZ = 0;
        for (const ob of obstacles) {
          if (ob.kind === 'circle') {
            const dx = mesh.position.x - ob.x;
            const dz = mesh.position.z - ob.z;
            const d = Math.hypot(dx, dz) || 0.001;
            const avoidR = ob.r + bodyPad + 0.85;
            if (d < avoidR) {
              const push = (avoidR - d) / avoidR;
              steerX += (dx / d) * push * 2.6;
              steerZ += (dz / d) * push * 2.6;
            }
          } else {
            const cx = THREE.MathUtils.clamp(mesh.position.x, ob.x - ob.hw, ob.x + ob.hw);
            const cz = THREE.MathUtils.clamp(mesh.position.z, ob.z - ob.hd, ob.z + ob.hd);
            const dx = mesh.position.x - cx;
            const dz = mesh.position.z - cz;
            const d = Math.hypot(dx, dz) || 0.001;
            const avoidR = bodyPad + 0.85;
            if (d < avoidR) {
              const push = (avoidR - d) / avoidR;
              steerX += (dx / d) * push * 2.8;
              steerZ += (dz / d) * push * 2.8;
            }
          }
        }
        if (steerX !== 0 || steerZ !== 0) {
          vx += steerX;
          vz += steerZ;
          st.wanderAngle = Math.atan2(vx, vz);
          const mag = Math.hypot(vx, vz);
          if (mag > speed * 1.35) {
            vx = (vx / mag) * speed * 1.35;
            vz = (vz / mag) * speed * 1.35;
          }
        }
      }

      mesh.position.x += vx * safeDt;
      mesh.position.z += vz * safeDt;

      // Soft circular fence steering & hard clamp (r = 22)
      const distCenter = Math.hypot(mesh.position.x, mesh.position.z);
      if (distCenter > FENCE_SOFT_START) {
        const inwardAngle = Math.atan2(-mesh.position.x, -mesh.position.z);
        const diff = wrapAngleDiff(inwardAngle - st.wanderAngle);
        st.wanderAngle += diff * Math.min(1, safeDt * 2.5);
      }
      const maxR = FENCE_RADIUS - 0.65 * scale;
      if (distCenter > maxR && distCenter > 0.001) {
        mesh.position.x = (mesh.position.x / distCenter) * maxR;
        mesh.position.z = (mesh.position.z / distCenter) * maxR;
        st.wanderAngle = Math.atan2(-mesh.position.x, -mesh.position.z);
      }

      // Hard push-out safety for obstacles so squishies never clip inside
      if (obstacles && obstacles.length > 0) {
        const hardPad = 0.62 * scale;
        for (const ob of obstacles) {
          if (ob.kind === 'circle') {
            const dx = mesh.position.x - ob.x;
            const dz = mesh.position.z - ob.z;
            const d = Math.hypot(dx, dz) || 0.001;
            const minR = ob.r + hardPad;
            if (d < minR) {
              mesh.position.x = ob.x + (dx / d) * minR;
              mesh.position.z = ob.z + (dz / d) * minR;
            }
          } else {
            const cx = THREE.MathUtils.clamp(mesh.position.x, ob.x - ob.hw, ob.x + ob.hw);
            const cz = THREE.MathUtils.clamp(mesh.position.z, ob.z - ob.hd, ob.z + ob.hd);
            const dx = mesh.position.x - cx;
            const dz = mesh.position.z - cz;
            const d = Math.hypot(dx, dz);
            if (d < hardPad) {
              if (d > 0.001) {
                mesh.position.x = cx + (dx / d) * hardPad;
                mesh.position.z = cz + (dz / d) * hardPad;
              } else {
                mesh.position.z = ob.z + ob.hd + hardPad;
              }
            }
          }
        }
      }
    }
  }

  // ── 2. Smooth 3D Y-Rotation Face Turning ────────────────────────────────
  let targetYaw = st.yaw;
  if (moving && (Math.abs(vx) > 0.05 || Math.abs(vz) > 0.05)) {
    targetYaw = Math.atan2(vx, vz);
  } else if (!sleeping) {
    const pdx = playerPos.x - mesh.position.x;
    const pdz = playerPos.z - mesh.position.z;
    const pd = Math.hypot(pdx, pdz);
    if (pd < 7.5 || st.petTimer > 0) {
      targetYaw = Math.atan2(pdx, pdz);
    }
  }
  const yawDiff = wrapAngleDiff(targetYaw - st.yaw);
  st.yaw += yawDiff * Math.min(1, safeDt * (st.petTimer > 0 ? 10 : 5.5));

  // ── 3. Pet Damped Spring Squish & Wiggle ────────────────────────────────
  let petWiggle = 0;
  if (st.petTimer > 0) {
    st.petTimer = Math.max(0, st.petTimer - safeDt);
    petWiggle = Math.sin(time * 24) * 0.14 * (st.petTimer / 1.65);
  }
  const forceY = (1 - st.petScaleY) * springK - st.petVelY * springDamp;
  st.petVelY += forceY * safeDt;
  st.petScaleY = THREE.MathUtils.clamp(st.petScaleY + st.petVelY * safeDt, 0.54, 1.38);
  // Volume preservation: when squished flat, widen XZ!
  st.petScaleXZ = 1 / Math.sqrt(Math.max(0.45, st.petScaleY));

  // ── 4. Natural Idle Breathing, Hop & Sleep Posture ──────────────────────
  let hopY = 0;
  let motionSy = 1;
  let motionSxz = 1;
  let tiltX = 0;
  let tiltZ = 0;

  if (st.sleepBlend > 0.5) {
    const breath = Math.sin(time * 1.4 + st.bobPhase);
    motionSy = 1 - 0.14 * st.sleepBlend + breath * 0.035;
    motionSxz = 1 + 0.11 * st.sleepBlend - breath * 0.02;
    tiltX = 0.06 * st.sleepBlend;
    tiltZ = Math.sin(time * 0.7 + st.bobPhase) * 0.03;
  } else if (moving) {
    const speedMul = happiness < 40 ? 0.55 : happiness >= 85 ? 1.18 : 1.0;
    st.walkPhase += safeDt * 10.5 * speedMul;
    const hop = Math.abs(Math.sin(st.walkPhase));
    hopY = hop * 0.17 * scale * bounceAmp * (happiness >= 80 ? 1.15 : 1.0);
    const land = 1 - hop;
    motionSy = 1 - land * 0.11 * bounceAmp + hop * 0.1 * bounceAmp;
    motionSxz = 1 + land * 0.08 * bounceAmp - hop * 0.06 * bounceAmp;
    tiltX = 0.08 * hop;
    tiltZ = Math.sin(st.walkPhase) * 0.075;
  } else {
    const breath = Math.sin(time * 2.4 + st.bobPhase);
    motionSy = 1 + breath * 0.045 * bounceAmp;
    motionSxz = 1 - breath * 0.028 * bounceAmp;
    tiltZ = Math.sin(time * 1.2 + st.bobPhase) * 0.035;
    if (happiness < 40) {
      motionSy *= 0.93;
      motionSxz *= 1.04;
      tiltX = 0.05;
    }
  }

  // Apply transforms anchored strictly at ground y = 0!
  const finalSy = motionSy * st.petScaleY;
  const finalSxz = motionSxz * st.petScaleXZ;
  st.bodyPivot.position.y = hopY;
  st.bodyPivot.scale.set(scale * finalSxz, scale * finalSy, scale * finalSxz);
  st.bodyPivot.rotation.set(tiltX, st.yaw, tiltZ + petWiggle);

  // Contact shadow shrinks & softens gracefully during hops
  const hopFactor = THREE.MathUtils.clamp(hopY / Math.max(0.001, 0.25 * scale), 0, 1);
  st.shadowMesh.scale.set(
    scale * (1.05 * finalSxz - hopFactor * 0.22),
    scale * (0.94 * finalSxz - hopFactor * 0.18),
    1,
  );
  st.shadowMat.opacity = 0.24 - hopFactor * 0.1;

  // Gentle ground glow pulse
  st.glowMat.opacity =
    (st.isRainbow || st.pattern === 'sparkle' ? 0.34 : st.softness === 'ultra' ? 0.24 : 0.12) +
    Math.sin(time * 2.4 + st.bobPhase) * 0.05;

  // ── 5. Tail Wag, Star Halo & Crown Motion ───────────────────────────────
  if (st.tailPivot) {
    const wagFreq = st.petTimer > 0 ? 18 : moving ? 9 : 2.8;
    const wagAmp = st.petTimer > 0 ? 0.48 : moving ? 0.28 : 0.12;
    st.tailPivot.rotation.y = Math.sin(time * wagFreq + st.bobPhase) * wagAmp;
  }
  if (st.starHalo) {
    const haloBaseY = st.hasCrown ? 1.24 : 1.12;
    st.starHalo.position.y = haloBaseY + Math.sin(time * 2.6 + st.bobPhase) * 0.06;
    st.starHalo.rotation.y = time * 1.4;
  }
  if (st.crown) {
    st.crown.rotation.y = Math.sin(time * 1.1 + st.bobPhase) * 0.08;
  }
  if (st.orbit) {
    st.orbit.rotation.y = time * 1.15;
    st.orbit.position.y = hopY * 0.55;
  }

  // ── 6. Rainbow Shimmer & Pet Warm Flash ─────────────────────────────────
  const petFlash = st.petTimer > 0 ? Math.min(1, st.petTimer / 0.6) * 0.28 : 0;
  if (st.isRainbow) {
    const hue = (time * 0.18 + st.bobPhase * 0.15) % 1;
    tempColor.setHSL(hue, 0.92, 0.66);
    tempEmissive.setHSL((hue + 0.12) % 1, 0.95, 0.6);
    st.bodyMat.sheenColor.copy(tempColor);
    st.bodyMat.emissive.copy(tempEmissive);
    st.bodyMat.emissiveIntensity = 0.16 + petFlash + Math.sin(time * 3 + st.bobPhase) * 0.04;
    for (const em of st.rainbowEarMats) {
      em.color.copy(tempColor);
      em.sheenColor.copy(tempEmissive);
      em.emissive.copy(tempEmissive);
      em.emissiveIntensity = 0.14 + petFlash * 0.6;
    }
  } else if (petFlash > 0) {
    st.bodyMat.emissive.setHex(0xffb8d0);
    st.bodyMat.emissiveIntensity = st.baseEmissiveIntensity + petFlash;
  } else if (st.bodyMat.emissiveIntensity !== st.baseEmissiveIntensity) {
    st.bodyMat.emissive.setHex(st.baseColorHex);
    st.bodyMat.emissiveIntensity = st.baseEmissiveIntensity;
  }

  // ── 7. Blinking Timer & Mood Face Texture Swap ──────────────────────────
  if (st.blinkTimer > 0) {
    st.blinkTimer = Math.max(0, st.blinkTimer - safeDt);
  } else {
    st.nextBlinkAt -= safeDt;
    if (st.nextBlinkAt <= 0) {
      st.blinkTimer = 0.14;
      st.nextBlinkAt = 2.6 + Math.random() * 2.6;
    }
  }

  const desiredMood: SquishyMood =
    st.petTimer > 0
      ? 'happy'
      : sleeping
        ? 'sleepy'
        : happiness < 40
          ? 'sad'
          : st.blinkTimer > 0
            ? 'blink'
            : 'normal';

  if (desiredMood !== st.currentMood) {
    st.currentMood = desiredMood;
    st.bodyMat.map = makeBodyTexture(st.species, st.color, st.pattern, desiredMood);
  }

  // ── 8. Pet Heart Burst Particles ────────────────────────────────────────
  if (st.petBurstTimer > 0) {
    st.petBurstTimer = Math.max(0, st.petBurstTimer - safeDt);
    const p = 1 - st.petBurstTimer / 1.2; // 0 -> 1
    for (let i = 0; i < st.petHearts.length; i++) {
      const hs = st.petHearts[i]!;
      hs.visible = true;
      const spreadA = (i / st.petHearts.length) * Math.PI * 2 + 0.4;
      const r = (0.28 + p * 0.46) * scale;
      hs.position.set(
        Math.cos(spreadA) * r,
        (0.75 + p * 0.92 + Math.sin(p * Math.PI) * 0.14) * scale,
        Math.sin(spreadA) * r,
      );
      const hm = hs.material as THREE.SpriteMaterial;
      hm.opacity = p < 0.7 ? 0.95 : (1 - (p - 0.7) / 0.3) * 0.95;
      hs.scale.setScalar((0.18 + Math.sin(p * Math.PI) * 0.14) * scale);
    }
  } else if (st.petHearts[0]?.visible) {
    for (const hs of st.petHearts) hs.visible = false;
  }

  // ── 9. Cozy Night Sleep Floating 'Z' Sprites ────────────────────────────
  if (st.sleepBlend > 0.35) {
    for (let i = 0; i < st.sleepZs.length; i++) {
      const zs = st.sleepZs[i]!;
      zs.visible = true;
      const cycle = ((time * 0.55 + i * 0.5 + st.bobPhase * 0.2) % 1);
      zs.position.set(
        (0.24 + cycle * 0.32 + Math.sin(cycle * Math.PI * 2) * 0.06) * scale,
        (0.78 + cycle * 0.85) * scale,
        0.1 * scale,
      );
      const zm = zs.material as THREE.SpriteMaterial;
      const fadeIn = Math.min(1, cycle * 4);
      const fadeOut = Math.min(1, (1 - cycle) * 2.5);
      zm.opacity = fadeIn * fadeOut * st.sleepBlend * 0.9;
      zs.scale.setScalar((0.16 + cycle * 0.14) * scale);
    }
  } else if (st.sleepZs[0]?.visible) {
    for (const zs of st.sleepZs) zs.visible = false;
  }

  // ── 10. Translucent Nameplate Bob & Camera Distance Fade ────────────────
  const camDist = camera.position.distanceTo(mesh.position);
  if (camDist >= 18) {
    st.label.visible = false;
  } else {
    st.label.visible = true;
    const fade = camDist <= 9.5 ? 0.92 : (1 - (camDist - 9.5) / 8.5) * 0.92;
    (st.label.material as THREE.SpriteMaterial).opacity = fade;
    const bob = Math.sin(time * 2.1 + st.bobPhase) * 0.03 * scale;
    st.label.position.y = st.labelBaseY + hopY * 0.85 + bob - st.sleepBlend * 0.12 * scale;
  }
}

export function disposeSquishyShared(): void {
  for (const geo of sharedGeos) geo.dispose();
  sharedGeos.clear();
  for (const mat of sharedMats) mat.dispose();
  sharedMats.clear();
  for (const tex of sharedTexs) tex.dispose();
  sharedTexs.clear();
  earMatCache.clear();

  mochiBodyGeo = null;
  shadowGeo = null;
  glowGeo = null;
  unitSphereGeo = null;
  unitConeGeo = null;
  unitCylGeo = null;
  crownBandGeo = null;
  crownTipGeo = null;
  smileArcGeo = null;
  catTailGeo = null;
  pigTailGeo = null;
  miniStarGeo = null;

  innerPinkMat = null;
  creamFluffMat = null;
  darkInkMat = null;
  owlBeakMat = null;
  pigSnoutMat = null;
  foxTipMat = null;
  goldCrownMat = null;
  pearlMat = null;
  starHaloMat = null;
  sleepZTex = null;
}
