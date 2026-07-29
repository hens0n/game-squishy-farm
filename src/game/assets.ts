import * as THREE from 'three';
import { SPECIES_ART } from '../data/catalog';
import type { Species } from '../data/types';

const loader = new THREE.TextureLoader();
const cache = new Map<Species, THREE.Texture>();

export function preloadSpeciesArt(): Promise<void> {
  const entries = Object.entries(SPECIES_ART) as [Species, string][];
  return Promise.all(
    entries.map(
      ([species, url]) =>
        new Promise<void>((resolve) => {
          loader.load(
            url,
            (tex) => {
              tex.colorSpace = THREE.SRGBColorSpace;
              tex.userData.shared = true;
              cache.set(species, tex);
              resolve();
            },
            undefined,
            () => resolve(), // fail soft — procedural faces still work
          );
        }),
    ),
  ).then(() => undefined);
}

export function getSpeciesTexture(species: Species): THREE.Texture | null {
  return cache.get(species) ?? null;
}
