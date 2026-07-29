import './style.css';
import { preloadSpeciesArt } from './game/assets';
import { App } from './ui/app';

async function boot() {
  const root = document.querySelector<HTMLElement>('#app');
  if (!root) throw new Error('#app missing');

  root.innerHTML = `
    <div class="auth-screen">
      <div class="auth-card" style="text-align:center">
        <img class="auth-mascot" src="/assets/squishy-blob.png" alt="" width="96" height="96" />
        <h1 style="margin:8px 0">Squishy Farm</h1>
        <p class="tagline">Loading soft friends…</p>
      </div>
    </div>`;
  await preloadSpeciesArt();
  const app = new App(root);
  app.start();
}

boot();
