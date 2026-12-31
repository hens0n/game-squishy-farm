import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

let envMap: THREE.Texture | null = null;
let activePmremEnv: THREE.Texture | null = null;

/** Soft golden-hour sky from Poly Haven (CC0) — drives IBL reflections & ambient color. */
export async function preloadEnvironment(): Promise<void> {
  return new Promise((resolve) => {
    new HDRLoader().load(
      '/env/kloppenheim_06_puresky_1k.hdr',
      (hdr) => {
        envMap = hdr;
        envMap.mapping = THREE.EquirectangularReflectionMapping;
        resolve();
      },
      undefined,
      (err) => {
        console.warn('[env] Failed to load HDR environment map:', err);
        resolve();
      },
    );
  });
}

export function applyEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
  if (!envMap) {
    if (activePmremEnv) {
      scene.environment = activePmremEnv;
      scene.environmentIntensity = 0.48;
    }
    return;
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const env = pmrem.fromEquirectangular(envMap).texture;
  if (activePmremEnv) activePmremEnv.dispose();
  activePmremEnv = env;
  scene.environment = env;
  scene.environmentIntensity = 0.48;
  pmrem.dispose();
  envMap.dispose();
  envMap = null;
}

export function disposeEnvironment(scene: THREE.Scene): void {
  if (scene.environment === activePmremEnv) {
    scene.environment = null;
  }
  if (activePmremEnv) {
    activePmremEnv.dispose();
    activePmremEnv = null;
  }
  if (envMap) {
    envMap.dispose();
    envMap = null;
  }
}
