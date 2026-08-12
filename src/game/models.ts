import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Catalog of GLBs under public/models.
 * - polyfork/: curated Polyfork farm set (prefer these)
 * - root: threejsassets free farm pack (Draco)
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
  pfDrumPlanter: '/models/polyfork/cut-open-drum-planter-7c42e7.glb',

  pfGrassTuftA: '/models/polyfork/grass-tuft-5ccff0.glb',
  pfGrassTuftB: '/models/polyfork/grass-tuft-62e90c.glb',
  pfGrassTuftC: '/models/polyfork/grass-tuft-a40a08.glb',
  pfBeachGrass: '/models/polyfork/beach-grass-tuft-0e699f.glb',
  pfDirtTile: '/models/polyfork/dirt-ground-tile-da4a60.glb',
  pfGrownDirt: '/models/polyfork/grown-over-dirt-tile-ea4ea0.glb',
  pfMeadowTile: '/models/polyfork/meadow-tile-d0d82a.glb',
  pfGrassTile: '/models/polyfork/grass-ground-tile-131ec0.glb',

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
  pfStoneWall: '/models/polyfork/low-stone-wall-8a8ea3.glb',

  pfHaystack: '/models/polyfork/haystack-77b0dd.glb',
  pfBarrelA: '/models/polyfork/barrel-8d63c4.glb',
  pfBarrelB: '/models/polyfork/barrel-aadc94.glb',
  pfBevCrate: '/models/polyfork/beverage-crate-c195c9.glb',
  pfCargoCrateA: '/models/polyfork/cargo-crate-696892.glb',
  pfCargoCrateB: '/models/polyfork/cargo-crate-9afc44.glb',
  pfFallenLog: '/models/polyfork/fallen-log-1685fb.glb',
  pfFirewood: '/models/polyfork/firewood-stack-8a2899.glb',
  pfWaterButt: '/models/polyfork/brass-fitted-water-butt-3bca1b.glb',
  pfWaterBlob: '/models/polyfork/cove-water-blob-1e44bb.glb',
  pfLanternPost: '/models/polyfork/lantern-post-f47665.glb',
  pfDockLantern: '/models/polyfork/dock-lantern-post-5e58a4.glb',
  pfBrassLamp: '/models/polyfork/brass-post-lamp-984201.glb',
  pfPaperLantern: '/models/polyfork/paper-lantern-3387e9.glb',
  pfParkBench: '/models/polyfork/park-bench-dc8b62.glb',
  pfPicnic: '/models/polyfork/picnic-table-4ee33a.glb',
  pfCampPicnic: '/models/polyfork/campsite-picnic-table-361d51.glb',
  pfBirdhouse: '/models/polyfork/birdhouse-post-66d6c1.glb',
  pfSandwichSign: '/models/polyfork/sandwich-board-sign-cb5e7c.glb',
  pfSignA: '/models/polyfork/signpost-8287c3.glb',
  pfSignB: '/models/polyfork/signpost-ed3d77.glb',
  pfHotDogCart: '/models/polyfork/hot-dog-cart-115192.glb',
  pfHandCart: '/models/polyfork/salvage-hand-cart-222304.glb',
  pfShopAwning: '/models/polyfork/shop-awning-f47171.glb',
  pfCorrugatedAwning: '/models/polyfork/corrugated-awning-e758eb.glb',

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

  // ── threejsassets ─────────────────────────────────────
  appleTree: '/models/apple-tree.glb',
  bazaarStall: '/models/bazaar-stall.glb',
  bigRedBarn: '/models/big-red-barn.glb',
  generalStore: '/models/bld-general-store-01.glb',
  bushRound: '/models/bush-round-01.glb',
  countrysideGrass: '/models/countryside-grass-tile.glb',
  crate: '/models/crate-01.glb',
  farmhouse: '/models/farmhouse.glb',
  grassMedian: '/models/grass-median-tile-01.glb',
  grassPasture: '/models/grass-pasture.glb',
  grassTuft: '/models/grass-tuft-scatter.glb',
  hayBale: '/models/hay-bale-square.glb',
  linesideOak: '/models/lineside-oak.glb',
  linesidePine: '/models/lineside-pine.glb',
  platformApron: '/models/platform-apron-tile.glb',
  platformBench: '/models/platform-bench.glb',
  platformGasLamp: '/models/platform-gas-lamp.glb',
  waterPond: '/models/water-pond-01.glb',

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
  kTreePineSmall: '/models/kenney/tree_pineSmallA.glb',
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
  kRockTallC: '/models/kenney/rock_tallC.glb',
  kFenceSimple: '/models/kenney/fence_simple.glb',
  kFenceLow: '/models/kenney/fence_simpleLow.glb',
  kFenceHigh: '/models/kenney/fence_simpleHigh.glb',
  kFenceGate: '/models/kenney/fence_gate.glb',
  kFencePlanks: '/models/kenney/fence_planks.glb',
  kFenceCorner: '/models/kenney/fence_corner.glb',
  kCropPumpkin: '/models/kenney/crop_pumpkin.glb',
  kCropCarrot: '/models/kenney/crop_carrot.glb',
  kCropMelon: '/models/kenney/crop_melon.glb',
  kCropTurnip: '/models/kenney/crop_turnip.glb',
  kCornC: '/models/kenney/crops_cornStageC.glb',
  kCornD: '/models/kenney/crops_cornStageD.glb',
  kWheat: '/models/kenney/crops_wheatStageB.glb',
  kDirtRow: '/models/kenney/crops_dirtRow.glb',
  kDirtSingle: '/models/kenney/crops_dirtSingle.glb',
  kMushroomRed: '/models/kenney/mushroom_red.glb',
  kMushroomTan: '/models/kenney/mushroom_tanGroup.glb',
  kLog: '/models/kenney/log.glb',
  kLogStack: '/models/kenney/log_stack.glb',
  kStump: '/models/kenney/stump_round.glb',
  kStumpOld: '/models/kenney/stump_old.glb',
  kPathStone: '/models/kenney/path_stone.glb',
  kPathStoneCircle: '/models/kenney/path_stoneCircle.glb',
  kPathWood: '/models/kenney/path_wood.glb',
  kSign: '/models/kenney/sign.glb',
  kTent: '/models/kenney/tent_smallOpen.glb',
  kCampfire: '/models/kenney/campfire_stones.glb',
  kHills: '/models/kenney/castle-ground-hills.glb',
  kRocksLarge: '/models/kenney/castle-rocks-large.glb',
  kRocksSmall: '/models/kenney/castle-rocks-small.glb',

  // Kenney Food Kit
  foodApple: '/models/kenney/food-apple.glb',
  foodBanana: '/models/kenney/food-banana.glb',
  foodBread: '/models/kenney/food-bread.glb',
  foodCabbage: '/models/kenney/food-cabbage.glb',
  foodCarrot: '/models/kenney/food-carrot.glb',
  foodCheese: '/models/kenney/food-cheese.glb',
  foodBowl: '/models/kenney/food-bowl.glb',
  foodCake: '/models/kenney/food-cake.glb',
  foodBarrel: '/models/kenney/food-barrel.glb',
  foodBag: '/models/kenney/food-bag.glb',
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

const cache = new Map<ModelKey, THREE.Object3D>();
let loader: GLTFLoader | null = null;

function getLoader(): GLTFLoader {
  if (loader) return loader;
  const draco = new DRACOLoader();
  draco.setDecoderPath('/draco/');
  loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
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

function loadGltf(url: string): Promise<THREE.Object3D | null> {
  return new Promise((resolve) => {
    getLoader().load(
      url,
      (gltf) => {
        prepRoot(gltf.scene);
        resolve(gltf.scene);
      },
      undefined,
      () => resolve(null),
    );
  });
}

export async function preloadModels(): Promise<void> {
  const entries = Object.entries(MODEL_URLS) as [ModelKey, string][];
  const batch = 12;
  for (let i = 0; i < entries.length; i += batch) {
    const slice = entries.slice(i, i + batch);
    await Promise.all(
      slice.map(async ([key, url]) => {
        const scene = await loadGltf(url);
        if (scene) cache.set(key, scene);
      }),
    );
  }
}

export function hasModel(key: ModelKey): boolean {
  return cache.has(key);
}

export function cloneModel(key: ModelKey): THREE.Object3D | null {
  const src = cache.get(key);
  if (!src) return null;
  const clone = src.clone(true);
  clone.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  return clone;
}

export type PlaceOpts = {
  y?: number;
  scale?: number;
  rotY?: number;
  randomYaw?: boolean;
};

export function placeModel(
  scene: THREE.Scene | THREE.Group,
  key: ModelKey,
  x: number,
  z: number,
  opts: PlaceOpts = {},
): THREE.Object3D | null {
  const root = cloneModel(key);
  if (!root) return null;
  const scale = opts.scale ?? 1;
  root.scale.setScalar(scale);
  root.position.set(x, opts.y ?? 0, z);
  if (opts.randomYaw) root.rotation.y = Math.random() * Math.PI * 2;
  else if (opts.rotY != null) root.rotation.y = opts.rotY;
  scene.add(root);
  return root;
}

/** Place first available key from a preference list. */
export function placeFirst(
  scene: THREE.Scene | THREE.Group,
  keys: ModelKey[],
  x: number,
  z: number,
  opts: PlaceOpts = {},
): THREE.Object3D | null {
  for (const key of keys) {
    if (hasModel(key)) return placeModel(scene, key, x, z, opts);
  }
  return null;
}

/** Place one of several keys (random among available). */
export function placeAny(
  scene: THREE.Scene | THREE.Group,
  keys: ModelKey[],
  x: number,
  z: number,
  opts: PlaceOpts = {},
): THREE.Object3D | null {
  const available = keys.filter(hasModel);
  if (!available.length) return null;
  const key = available[Math.floor(Math.random() * available.length)]!;
  return placeModel(scene, key, x, z, { randomYaw: true, ...opts });
}

export const TREE_KEYS: ModelKey[] = [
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
  'appleTree',
  'linesideOak',
  'linesidePine',
];

export const BUSH_KEYS: ModelKey[] = [
  'pfLeafyBush',
  'pfRoundBush',
  'pfBush',
  'kBush',
  'kBushDetailed',
  'kBushLarge',
  'kBushSmall',
  'kBushTriangle',
  'bushRound',
];

export const FLOWER_KEYS: ModelKey[] = [
  'pfFlowerPlanterA',
  'pfFlowerPlanterB',
  'pfPlanter',
  'kFlowerPurpleA',
  'kFlowerPurpleB',
  'kFlowerRedA',
  'kFlowerRedB',
  'kFlowerYellowA',
  'kFlowerYellowB',
  'kFlowerYellowC',
];

export const GRASS_KEYS: ModelKey[] = [
  'pfGrassTuftA',
  'pfGrassTuftB',
  'pfGrassTuftC',
  'pfBeachGrass',
  'kGrass',
  'kGrassLarge',
  'kGrassLeafs',
  'kGrassLeafsLarge',
  'grassTuft',
];

export const ROCK_KEYS: ModelKey[] = [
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
  'kRockFlat',
  'kRockTallA',
  'kRockTallB',
  'kRocksSmall',
];

export const PATH_KEYS: ModelKey[] = [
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

export const FENCE_KEYS: ModelKey[] = [
  'pfPalisade',
  'pfSalvageFence',
  'kFenceSimple',
  'kFenceLow',
  'kFencePlanks',
];

export const MARKET_GOODS: ModelKey[] = [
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
