import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

let envMap: THREE.Texture | null = null;

/** Soft golden-hour sky from Poly Haven (CC0) — drives IBL reflections & ambient color. */
export async function preloadEnvironment(): Promise<void> {
  return new Promise((resolve) => {
    new RGBELoader().load(
      '/env/kloppenheim_06_puresky_1k.hdr',
      (hdr) => {
        envMap = hdr;
        envMap.mapping = THREE.EquirectangularReflectionMapping;
        resolve();
      },
      undefined,
      () => resolve(),
    );
  });
}

export function applyEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
  if (!envMap) return;
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const env = pmrem.fromEquirectangular(envMap).texture;
  scene.environment = env;
  // Keep painted sky dome for background — env only for lighting
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  envMap.dispose();
  envMap = null;
}
