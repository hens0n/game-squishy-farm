import './style.css';
import { preloadGameArt } from './game/assets';
import { preloadEnvironment } from './game/env';
import { preloadModels } from './game/models';
import { getSpeciesArtDataUrl } from './game/squishyArt';
import { App } from './ui/app';

async function boot() {
  const root = document.querySelector<HTMLElement>('#app');
  if (!root) throw new Error('#app missing');

  const blobArt = getSpeciesArtDataUrl('blob');
  const bunnyArt = getSpeciesArtDataUrl('bunny');
  const catArt = getSpeciesArtDataUrl('cat');

  root.innerHTML = `
    <div class="auth-screen">
      <div class="auth-card" style="text-align:center">
        <div class="auth-mascot-row">
          <img class="auth-mascot side" src="${bunnyArt}" alt="" width="64" height="64" />
          <img class="auth-mascot" src="${blobArt}" alt="" width="110" height="110" />
          <img class="auth-mascot side" src="${catArt}" alt="" width="64" height="64" />
        </div>
        <h1 class="auth-logo" style="margin:4px 0 0"><span style="
          font-family: Fredoka, Nunito, system-ui, sans-serif;
          font-size: 2rem;
          font-weight: 700;
          background: linear-gradient(120deg, #e84d8a, #9b5cff, #4ec4e8);
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
        ">Squishy Farm</span></h1>
        <p class="tagline" id="boot-status">Planting flowers…</p>
        <div class="boot-progress" aria-hidden="true">
          <div class="boot-progress-fill" id="boot-fill"></div>
        </div>
      </div>
    </div>`;

  const fillEl = root.querySelector<HTMLElement>('#boot-fill');
  const statusEl = root.querySelector<HTMLElement>('#boot-status');
  const stages = [
    'Planting wildflowers…',
    'Fluffing squishies…',
    'Warming the bakery oven…',
    'Painting the pond…',
    'Almost ready!',
  ];
  let modelsDone = 0;
  let modelsTotal = 1;
  let extrasDone = 0;
  const updateBootProgress = () => {
    const frac = Math.min(1, (modelsDone / Math.max(1, modelsTotal)) * 0.85 + (extrasDone / 2) * 0.15);
    if (fillEl) fillEl.style.width = `${Math.round(frac * 100)}%`;
    if (statusEl) {
      const idx = Math.min(stages.length - 1, Math.floor(frac * stages.length));
      statusEl.textContent = stages[idx]!;
    }
  };

  try {
    await Promise.all([
      preloadGameArt().then(() => {
        extrasDone++;
        updateBootProgress();
      }),
      preloadModels((loaded, total) => {
        modelsDone = loaded;
        modelsTotal = total;
        updateBootProgress();
      }),
      preloadEnvironment().then(() => {
        extrasDone++;
        updateBootProgress();
      }),
    ]);
    const app = new App(root);
    app.start();
  } catch (err) {
    console.error('Failed to boot Squishy Farm:', err);
    root.innerHTML = `
      <div class="auth-screen">
        <div class="auth-card" style="text-align:center">
          <h1>Squishy Farm</h1>
          <p class="tagline">Oops — something went wrong while growing the farm.</p>
          <button type="button" class="btn primary big" onclick="location.reload()">Try again</button>
        </div>
      </div>`;
  }
}

boot();
