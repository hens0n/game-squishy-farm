import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Clean non-Draco GLB catalog under public/models:
 * - polyfork/: curated cozy farm models
 * - kenney/: Kenney Nature Kit + Food Kit (CC0)
 */
export const MODEL_URLS = {
  // ── Polyfork (curated cozy farm) ──────────────────────
  pfMushroomCottage: '/models/polyfork/mushroom-cottage-1135d1.glb',
  pfLogCabin: '/models/polyfork/log-cabin-4fac3b.glb',
  pfGreenhouse: '/models/polyfork/greenhouse-module-0c233d.glb',
  pfMarketStall: '/models/polyfork/market-stall-94937d.glb',
  pfBreadOven: '/models/polyfork/clay-bread-oven-860b06.glb',
  pfOuthouse: '/models/polyfork/forest-outhouse-e968d1.glb',
  pfWaterTower: '/models/polyfork/brass-water-tower-b0c6d9.glb',
  pfSilo: '/models/polyfork/rolled-plate-silo-42304a.glb',
  pfDomeDwelling: '/models/polyfork/copper-dome-dwelling-dc8848.glb',

  pfOak: '/models/polyfork/oak-tree-50ee7c.glb',
  pfPine: '/models/polyfork/pine-tree-3ea075.glb',
  pfMaple: '/models/polyfork/maple-tree-65fa12.glb',
  pfBirch: '/models/polyfork/birch-tree-181b33.glb',
  pfFruitTree: '/models/polyfork/fruit-tree-4bb1af.glb',
  pfCherryBlossom: '/models/polyfork/cherry-blossom-tree-3f7ab7.glb',
  pfBroadOak: '/models/polyfork/broadleaf-oak-997c22.glb',

  pfBush: '/models/polyfork/bush-8bb596.glb',
  pfLeafyBush: '/models/polyfork/leafy-bush-d37bba.glb',
  pfRoundBush: '/models/polyfork/round-bush-cd2ac0.glb',
  pfFern: '/models/polyfork/fern-plant-1559b8.glb',
  pfMushroom: '/models/polyfork/mushroom-679e55.glb',
  pfCattail: '/models/polyfork/cattail-reed-6abbb3.glb',
  pfCropBed: '/models/polyfork/bed-crop-plant-1d5ab7.glb',
  pfFlowerPlanterA: '/models/polyfork/flower-planter-500ed2.glb',
  pfFlowerPlanterB: '/models/polyfork/flower-planter-550bfb.glb',
  pfPlanter: '/models/polyfork/planter-f0dab0.glb',
  pfLedgePlanter: '/models/polyfork/ledge-planter-box-2f38f5.glb',

  pfGrassTuftA: '/models/polyfork/grass-tuft-5ccff0.glb',
  pfGrassTuftB: '/models/polyfork/grass-tuft-62e90c.glb',
  pfGrassTuftC: '/models/polyfork/grass-tuft-a40a08.glb',
  pfBeachGrass: '/models/polyfork/beach-grass-tuft-0e699f.glb',
  pfDirtTile: '/models/polyfork/dirt-ground-tile-da4a60.glb',

  pfFieldRock: '/models/polyfork/field-rock-5e37c6.glb',
  pfGardenRock: '/models/polyfork/garden-rock-2d3b51.glb',
  pfMediumRock: '/models/polyfork/medium-rock-e08405.glb',
  pfSmallRockA: '/models/polyfork/small-rock-457be8.glb',
  pfSmallRockB: '/models/polyfork/small-rock-d43710.glb',
  pfSmallRockC: '/models/polyfork/small-rock-db33a7.glb',
  pfPathA: '/models/polyfork/path-stone-a-aead48.glb',
  pfPathB: '/models/polyfork/path-stone-b-6ed75c.glb',
  pfPathRound: '/models/polyfork/round-path-stone-4130f3.glb',
  pfPathSlab: '/models/polyfork/slab-path-stone-e526f7.glb',
  pfPathLarge: '/models/polyfork/large-path-stone-1b0844.glb',
  pfPathSmall: '/models/polyfork/small-path-stone-1679ff.glb',

  pfPalisade: '/models/polyfork/palisade-fence-section-471b1b.glb',
  pfSalvageFence: '/models/polyfork/salvage-fence-run-e9538a.glb',

  pfHaystack: '/models/polyfork/haystack-77b0dd.glb',
  pfBarrelA: '/models/polyfork/barrel-8d63c4.glb',
  pfBarrelB: '/models/polyfork/barrel-aadc94.glb',
  pfBevCrate: '/models/polyfork/beverage-crate-c195c9.glb',
  pfCargoCrateA: '/models/polyfork/cargo-crate-696892.glb',
  pfCargoCrateB: '/models/polyfork/cargo-crate-9afc44.glb',
  pfFallenLog: '/models/polyfork/fallen-log-1685fb.glb',
  pfFirewood: '/models/polyfork/firewood-stack-8a2899.glb',
  pfWaterButt: '/models/polyfork/brass-fitted-water-butt-3bca1b.glb',
  pfLanternPost: '/models/polyfork/lantern-post-f47665.glb',
  pfDockLantern: '/models/polyfork/dock-lantern-post-5e58a4.glb',
  pfBrassLamp: '/models/polyfork/brass-post-lamp-984201.glb',
  pfParkBench: '/models/polyfork/park-bench-dc8b62.glb',
  pfPicnic: '/models/polyfork/picnic-table-4ee33a.glb',
  pfCampPicnic: '/models/polyfork/campsite-picnic-table-361d51.glb',
  pfBirdhouse: '/models/polyfork/birdhouse-post-66d6c1.glb',
  pfSandwichSign: '/models/polyfork/sandwich-board-sign-cb5e7c.glb',
  pfSignA: '/models/polyfork/signpost-8287c3.glb',
  pfSignB: '/models/polyfork/signpost-ed3d77.glb',
  pfHotDogCart: '/models/polyfork/hot-dog-cart-115192.glb',
  pfHandCart: '/models/polyfork/salvage-hand-cart-222304.glb',

  pfApple: '/models/polyfork/apple-b15012.glb',
  pfBanana: '/models/polyfork/banana-09c206.glb',
  pfCarrot: '/models/polyfork/carrot-1f7e61.glb',
  pfCorn: '/models/polyfork/corn-cob-769fd8.glb',
  pfPumpkin: '/models/polyfork/pumpkin-5f977e.glb',
  pfBread: '/models/polyfork/bread-loaf-0e0ab5.glb',
  pfCupcake: '/models/polyfork/cupcake-827a79.glb',
  pfPie: '/models/polyfork/pie-c27178.glb',
  pfMuffin: '/models/polyfork/muffin-e3bd16.glb',
  pfCherries: '/models/polyfork/cherry-pair-71cfe9.glb',
  pfEggplant: '/models/polyfork/eggplant-0a3892.glb',
  pfAvocado: '/models/polyfork/avocado-85f504.glb',
  pfPineapple: '/models/polyfork/pineapple-bb287a.glb',
  pfLayerCake: '/models/polyfork/layer-cake-45d142.glb',
  pfGingerbread: '/models/polyfork/gingerbread-man-4766ed.glb',
  pfBagel: '/models/polyfork/bagel-d8a6bb.glb',
  pfBaguette: '/models/polyfork/baguette-4eb3a2.glb',

  // ── Kenney Nature Kit (CC0) ───────────────────────────
  kTreeOak: '/models/kenney/tree_oak.glb',
  kTreeOakDark: '/models/kenney/tree_oak_dark.glb',
  kTreeDetailed: '/models/kenney/tree_detailed.glb',
  kTreeDetailedDark: '/models/kenney/tree_detailed_dark.glb',
  kTreeDefault: '/models/kenney/tree_default.glb',
  kTreeTall: '/models/kenney/tree_tall.glb',
  kTreeFat: '/models/kenney/tree_fat.glb',
  kTreeCone: '/models/kenney/tree_cone.glb',
  kTreeSimple: '/models/kenney/tree_simple.glb',
  kTreePineTallA: '/models/kenney/tree_pineTallA_detailed.glb',
  kTreePineTallB: '/models/kenney/tree_pineTallB_detailed.glb',
  kTreePineRound: '/models/kenney/tree_pineRoundA.glb',
  kTreeSmall: '/models/kenney/tree_small.glb',
  kTreeThin: '/models/kenney/tree_thin.glb',
  kTreePlateau: '/models/kenney/tree_plateau.glb',
  kBush: '/models/kenney/plant_bush.glb',
  kBushDetailed: '/models/kenney/plant_bushDetailed.glb',
  kBushLarge: '/models/kenney/plant_bushLarge.glb',
  kBushSmall: '/models/kenney/plant_bushSmall.glb',
  kBushTriangle: '/models/kenney/plant_bushTriangle.glb',
  kFlowerPurpleA: '/models/kenney/flower_purpleA.glb',
  kFlowerPurpleB: '/models/kenney/flower_purpleB.glb',
  kFlowerRedA: '/models/kenney/flower_redA.glb',
  kFlowerRedB: '/models/kenney/flower_redB.glb',
  kFlowerYellowA: '/models/kenney/flower_yellowA.glb',
  kFlowerYellowB: '/models/kenney/flower_yellowB.glb',
  kFlowerYellowC: '/models/kenney/flower_yellowC.glb',
  kGrass: '/models/kenney/grass.glb',
  kGrassLarge: '/models/kenney/grass_large.glb',
  kGrassLeafs: '/models/kenney/grass_leafs.glb',
  kGrassLeafsLarge: '/models/kenney/grass_leafsLarge.glb',
  kRockLargeA: '/models/kenney/rock_largeA.glb',
  kRockLargeB: '/models/kenney/rock_largeB.glb',
  kRockLargeC: '/models/kenney/rock_largeC.glb',
  kRockSmallA: '/models/kenney/rock_smallA.glb',
  kRockSmallB: '/models/kenney/rock_smallB.glb',
  kRockSmallC: '/models/kenney/rock_smallC.glb',
  kRockFlat: '/models/kenney/rock_smallFlatA.glb',
  kRockTallA: '/models/kenney/rock_tallA.glb',
  kRockTallB: '/models/kenney/rock_tallB.glb',
  kFenceSimple: '/models/kenney/fence_simple.glb',
  kFenceLow: '/models/kenney/fence_simpleLow.glb',
  kFenceGate: '/models/kenney/fence_gate.glb',
  kFencePlanks: '/models/kenney/fence_planks.glb',
  kCropPumpkin: '/models/kenney/crop_pumpkin.glb',
  kCropCarrot: '/models/kenney/crop_carrot.glb',
  kCropMelon: '/models/kenney/crop_melon.glb',
  kCornC: '/models/kenney/crops_cornStageC.glb',
  kCornD: '/models/kenney/crops_cornStageD.glb',
  kWheat: '/models/kenney/crops_wheatStageB.glb',
  kDirtSingle: '/models/kenney/crops_dirtSingle.glb',
  kMushroomRed: '/models/kenney/mushroom_red.glb',
  kMushroomTan: '/models/kenney/mushroom_tanGroup.glb',
  kLog: '/models/kenney/log.glb',
  kLogStack: '/models/kenney/log_stack.glb',
  kStump: '/models/kenney/stump_round.glb',
  kPathStone: '/models/kenney/path_stone.glb',
  kPathStoneCircle: '/models/kenney/path_stoneCircle.glb',
  kPathWood: '/models/kenney/path_wood.glb',
  kSign: '/models/kenney/sign.glb',
  kTent: '/models/kenney/tent_smallOpen.glb',
  kCampfire: '/models/kenney/campfire_stones.glb',
  kHills: '/models/kenney/castle-ground-hills.glb',
  kRocksSmall: '/models/kenney/castle-rocks-small.glb',

  // Kenney Food Kit
  foodApple: '/models/kenney/food-apple.glb',
  foodBanana: '/models/kenney/food-banana.glb',
  foodBread: '/models/kenney/food-bread.glb',
  foodCabbage: '/models/kenney/food-cabbage.glb',
  foodCarrot: '/models/kenney/food-carrot.glb',
  foodCheese: '/models/kenney/food-cheese.glb',
  foodCake: '/models/kenney/food-cake.glb',
  foodBarrel: '/models/kenney/food-barrel.glb',
  foodPumpkin: '/models/kenney/food-pumpkin.glb',
  foodStrawberry: '/models/kenney/food-strawberry.glb',
  foodTomato: '/models/kenney/food-tomato.glb',
  foodBroccoli: '/models/kenney/food-broccoli.glb',
  foodCorn: '/models/kenney/food-corn.glb',
  foodLemon: '/models/kenney/food-lemon.glb',
  foodWatermelon: '/models/kenney/food-watermelon.glb',
  foodPie: '/models/kenney/food-pie.glb',
  foodMuffin: '/models/kenney/food-muffin.glb',
} as const;

export type ModelKey = keyof typeof MODEL_URLS;

export interface InstancingPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  localMatrix: THREE.Matrix4;
}

export interface ModelMeta {
  scene: THREE.Object3D;
  size: THREE.Vector3;
  minY: number;
  maxDim: number;
  instancingParts: InstancingPart[];
}

const cache = new Map<ModelKey, ModelMeta>();
let loader: GLTFLoader | null = null;

// 1x1 white PNG fallback for Kenney GLBs referencing external Textures/colormap.png
const MISSING_COLORMAP_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function getLoader(): GLTFLoader {
  if (loader) return loader;
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) =>
    url.includes('Textures/colormap.png') ? MISSING_COLORMAP_DATA_URI : url,
  );
  loader = new GLTFLoader(manager);
  return loader;
}

function prepRoot(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      const std = m as THREE.MeshStandardMaterial;
      if (std.map) std.map.colorSpace = THREE.SRGBColorSpace;
      if ('roughness' in std && typeof std.roughness === 'number') {
        std.roughness = Math.min(1, Math.max(0.45, std.roughness));
      }
    }
  });
}

function buildMeta(root: THREE.Object3D): ModelMeta {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(size);
  } else {
    size.set(1, 1, 1);
  }
  const minY = Number.isFinite(box.min.y) ? box.min.y : 0;
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);

  const instancingParts: InstancingPart[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (Array.isArray(mesh.material)) return;
    if (!mesh.material) return;
    const localMatrix = mesh.matrixWorld.clone();
    instancingParts.push({
      geometry: mesh.geometry,
      material: mesh.material,
      localMatrix,
    });
  });

  return { scene: root, size, minY, maxDim, instancingParts };
}

function loadGltf(key: ModelKey, url: string): Promise<ModelMeta | null> {
  return new Promise((resolve) => {
    getLoader().load(
      url,
      (gltf) => {
        prepRoot(gltf.scene);
        resolve(buildMeta(gltf.scene));
      },
      undefined,
      (err) => {
        console.warn(`[models] Failed to load ${key} (${url}):`, err);
        resolve(null);
      },
    );
  });
}

/** High-concurrency sliding worker pool (no serial batch stalls). */
export async function preloadModels(): Promise<void> {
  const entries = Object.entries(MODEL_URLS) as [ModelKey, string][];
  const concurrency = 24;
  let nextIdx = 0;

  async function worker(): Promise<void> {
    while (nextIdx < entries.length) {
      const idx = nextIdx++;
      const [key, url] = entries[idx]!;
      const meta = await loadGltf(key, url);
      if (meta) cache.set(key, meta);
    }
  }

  const workers: Promise<void>[] = [];
  for (let i = 0; i < Math.min(concurrency, entries.length); i++) {
    workers.push(worker());
  }
  await Promise.all(workers);
}

export function hasModel(key: ModelKey): boolean {
  return cache.has(key);
}

export function getModelMeta(key: ModelKey): ModelMeta | null {
  return cache.get(key) ?? null;
}

export function getInstancingParts(key: ModelKey): InstancingPart[] {
  return cache.get(key)?.instancingParts ?? [];
}

/** Dispose all cached model geometries, materials, and textures. */
export function disposeModelCache(): void {
  const disposedGeo = new Set<THREE.BufferGeometry>();
  const disposedMat = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();

  for (const meta of cache.values()) {
    meta.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.geometry && !disposedGeo.has(mesh.geometry)) {
        disposedGeo.add(mesh.geometry);
        mesh.geometry.dispose();
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m || disposedMat.has(m)) continue;
        disposedMat.add(m);
        const std = m as THREE.MeshStandardMaterial;
        const maps = [
          std.map,
          std.normalMap,
          std.roughnessMap,
          std.metalnessMap,
          std.emissiveMap,
          std.aoMap,
        ];
        for (const tex of maps) {
          if (tex && !disposedTex.has(tex)) {
            disposedTex.add(tex);
            tex.dispose();
          }
        }
        m.dispose();
      }
    });
  }
  cache.clear();
  loader = null;
}

export type PlaceOpts = {
  y?: number;
  scale?: number;
  targetHeight?: number;
  targetWidth?: number;
  targetDepth?: number;
  rotY?: number;
  randomYaw?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  seatOnGround?: boolean;
};

/** Compute uniform scale from optional targetHeight / targetWidth / targetDepth or explicit scale. */
export function computeNormalizedScale(key: ModelKey, opts: PlaceOpts = {}): number {
  const meta = cache.get(key);
  if (!meta) return opts.scale ?? 1;
  if (opts.targetHeight != null) {
    return opts.targetHeight / Math.max(meta.size.y, 0.01);
  }
  if (opts.targetWidth != null) {
    const horiz = Math.max(meta.size.x, meta.size.z, 0.01);
    return opts.targetWidth / horiz;
  }
  if (opts.targetDepth != null) {
    return opts.targetDepth / Math.max(meta.size.z, 0.01);
  }
  return opts.scale ?? 1;
}

export function cloneModel(
  key: ModelKey,
  castShadow = true,
  receiveShadow = true,
): THREE.Object3D | null {
  const meta = cache.get(key);
  if (!meta) return null;
  const clone = meta.scene.clone(true);
  clone.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      mesh.userData.sharedAsset = true;
    }
  });
  return clone;
}

export function placeModel(
  scene: THREE.Object3D,
  key: ModelKey,
  x: number,
  z: number,
  opts: PlaceOpts = {},
): THREE.Object3D | null {
  const meta = cache.get(key);
  if (!meta) return null;
  const castShadow = opts.castShadow ?? true;
  const receiveShadow = opts.receiveShadow ?? true;
  const root = cloneModel(key, castShadow, receiveShadow);
  if (!root) return null;

  const scale = computeNormalizedScale(key, opts);
  root.scale.setScalar(scale);

  const seat = opts.seatOnGround ?? true;
  const baseY = opts.y ?? 0;
  const yOffset = seat ? -meta.minY * scale : 0;
  root.position.set(x, baseY + yOffset, z);

  if (opts.randomYaw) root.rotation.y = Math.random() * Math.PI * 2;
  else if (opts.rotY != null) root.rotation.y = opts.rotY;

  scene.add(root);
  return root;
}

/** Place first available key from a preference list. */
export function placeFirst(
  scene: THREE.Object3D,
  keys: readonly ModelKey[],
  x: number,
  z: number,
  opts: PlaceOpts = {},
): THREE.Object3D | null {
  for (const key of keys) {
    if (hasModel(key)) return placeModel(scene, key, x, z, opts);
  }
  return null;
}

/** Place one of several keys (deterministic/random among available). */
export function placeAny(
  scene: THREE.Object3D,
  keys: readonly ModelKey[],
  x: number,
  z: number,
  opts: PlaceOpts = {},
): THREE.Object3D | null {
  const available = keys.filter(hasModel);
  if (!available.length) return null;
  const key = available[Math.floor(Math.random() * available.length)]!;
  return placeModel(scene, key, x, z, { randomYaw: true, ...opts });
}

export const TREE_KEYS: readonly ModelKey[] = [
  'pfOak',
  'pfBroadOak',
  'pfMaple',
  'pfBirch',
  'pfPine',
  'pfFruitTree',
  'pfCherryBlossom',
  'kTreeOak',
  'kTreeOakDark',
  'kTreeDetailed',
  'kTreeDetailedDark',
  'kTreeDefault',
  'kTreeTall',
  'kTreeFat',
  'kTreeCone',
  'kTreeSimple',
  'kTreePineTallA',
  'kTreePineTallB',
  'kTreePineRound',
  'kTreeSmall',
  'kTreeThin',
  'kTreePlateau',
];

export const BUSH_KEYS: readonly ModelKey[] = [
  'pfLeafyBush',
  'pfRoundBush',
  'pfBush',
  'kBush',
  'kBushDetailed',
  'kBushLarge',
  'kBushSmall',
  'kBushTriangle',
];

/** Natural wild ground flowers only (no boxy wooden planters). */
export const FLOWER_KEYS: readonly ModelKey[] = [
  'kFlowerPurpleA',
  'kFlowerPurpleB',
  'kFlowerRedA',
  'kFlowerRedB',
  'kFlowerYellowA',
  'kFlowerYellowB',
  'kFlowerYellowC',
];

export const PLANTER_KEYS: readonly ModelKey[] = [
  'pfFlowerPlanterA',
  'pfFlowerPlanterB',
  'pfLedgePlanter',
  'pfPlanter',
];

export const GRASS_KEYS: readonly ModelKey[] = [
  'pfGrassTuftA',
  'pfGrassTuftB',
  'pfGrassTuftC',
  'pfBeachGrass',
  'kGrass',
  'kGrassLarge',
  'kGrassLeafs',
  'kGrassLeafsLarge',
];

export const ROCK_KEYS: readonly ModelKey[] = [
  'pfFieldRock',
  'pfGardenRock',
  'pfMediumRock',
  'pfSmallRockA',
  'pfSmallRockB',
  'pfSmallRockC',
  'kRockLargeA',
  'kRockLargeB',
  'kRockLargeC',
  'kRockSmallA',
  'kRockSmallB',
  'kRockSmallC',
  'kRockTallA',
  'kRockTallB',
  'kRocksSmall',
];

export const PATH_KEYS: readonly ModelKey[] = [
  'pfPathA',
  'pfPathB',
  'pfPathRound',
  'pfPathSlab',
  'pfPathLarge',
  'pfPathSmall',
  'kPathStone',
  'kPathWood',
  'kRockFlat',
];

/** Cohesive wooden farm fences (normalized by targetHeight). */
export const FENCE_KEYS: readonly ModelKey[] = [
  'pfPalisade',
  'kFenceSimple',
  'kFencePlanks',
  'kFenceLow',
];

export const MARKET_GOODS: readonly ModelKey[] = [
  'pfApple',
  'pfBanana',
  'pfCarrot',
  'pfCorn',
  'pfPumpkin',
  'pfBread',
  'pfCupcake',
  'pfPie',
  'pfMuffin',
  'pfCherries',
  'pfEggplant',
  'pfAvocado',
  'pfPineapple',
  'pfLayerCake',
  'pfGingerbread',
  'pfBagel',
  'pfBaguette',
  'foodApple',
  'foodBanana',
  'foodBread',
  'foodCake',
  'foodCheese',
  'foodPumpkin',
  'foodStrawberry',
  'foodTomato',
  'foodPie',
  'foodMuffin',
  'foodWatermelon',
  'foodCabbage',
  'foodCarrot',
  'foodBroccoli',
  'foodCorn',
  'foodLemon',
];
