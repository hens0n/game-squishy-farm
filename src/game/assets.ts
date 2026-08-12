import * as THREE from 'three';
import { SPECIES_ART, SPECIES_LIST } from '../data/catalog';
import type { Species } from '../data/types';
import { ensureSpeciesArt, preloadAllSpeciesArt } from './squishyArt';

const loader = new THREE.TextureLoader();

/** Environment / prop art under public/assets */
export const ENV_ART = {
  grass: '/assets/tex-grass.png',
  path: '/assets/tex-path.png',
  wood: '/assets/tex-wood.png',
  leaves: '/assets/tex-leaves.png',
  farmer: '/assets/farmer.png',
  propHeart: '/assets/prop-heart.png',
  propWorkshop: '/assets/prop-workshop.png',
  propMarket: '/assets/prop-market.png',
} as const;

export type EnvArtKey = keyof typeof ENV_ART;

const speciesCache = new Map<Species, THREE.Texture>();
const envCache = new Map<string, THREE.Texture>();

function loadTexture(url: string, opts?: { repeat?: number; flipY?: boolean }): Promise<THREE.Texture | null> {
  return new Promise((resolve) => {
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.userData.shared = true;
        if (opts?.repeat != null) {
          tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
          tex.repeat.set(opts.repeat, opts.repeat);
          tex.anisotropy = 8;
        }
        if (opts?.flipY != null) tex.flipY = opts.flipY;
        resolve(tex);
      },
      undefined,
      () => resolve(null),
    );
  });
}

export async function preloadGameArt(): Promise<void> {
  // Unique procedural dumpling art (PNG set was identical placeholders)
  preloadAllSpeciesArt(SPECIES_LIST);
  for (const s of SPECIES_LIST) {
    speciesCache.set(s, ensureSpeciesArt(s));
  }

  // Keep PNG paths warm only if we ever fall back — optional, skip heavy dupes
  void SPECIES_ART;

  await Promise.all([
    loadTexture(ENV_ART.grass, { repeat: 14 }).then((t) => t && envCache.set('grass', t)),
    loadTexture(ENV_ART.path, { repeat: 4 }).then((t) => t && envCache.set('path', t)),
    loadTexture(ENV_ART.wood, { repeat: 2 }).then((t) => t && envCache.set('wood', t)),
    loadTexture(ENV_ART.leaves, { repeat: 1 }).then((t) => t && envCache.set('leaves', t)),
    loadTexture(ENV_ART.farmer).then((t) => t && envCache.set('farmer', t)),
    loadTexture(ENV_ART.propHeart).then((t) => t && envCache.set('propHeart', t)),
    loadTexture(ENV_ART.propWorkshop).then((t) => t && envCache.set('propWorkshop', t)),
    loadTexture(ENV_ART.propMarket).then((t) => t && envCache.set('propMarket', t)),
  ]);
}

/** @deprecated use preloadGameArt */
export function preloadSpeciesArt(): Promise<void> {
  return preloadGameArt();
}

export function getSpeciesTexture(species: Species): THREE.Texture | null {
  return speciesCache.get(species) ?? ensureSpeciesArt(species);
}

export function getEnvTexture(key: EnvArtKey): THREE.Texture | null {
  return envCache.get(key) ?? null;
}

/** Clone a shared map for unique UV/repeat if needed */
export function cloneMap(src: THREE.Texture | null): THREE.Texture | null {
  if (!src) return null;
  const c = src.clone();
  c.needsUpdate = true;
  return c;
}
