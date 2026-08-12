# Squishy Farm

A cozy **local** 3rd-person farm game for kids: craft squishy dumpling toys, breed rare traits, fill your album, and grow your farm.

Everything runs in the browser on your computer. Profiles and saves use **localStorage** — no server, no cloud.

## Play

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

## Controls

| Input | Action |
|-------|--------|
| On-screen stick | Walk (touch / kids) |
| ✨ / 💕 / 🎒 buttons | Interact · Pet · Bag |
| Tap buildings or glowing rings | Open Workshop / Pen / Gift Stall / Pasture |
| Tap a squishy | Pet |
| `W A S D` / arrows | Walk |
| Right-drag / middle-drag | Look · double-click free look |
| `Q` / `E` | Rotate camera (backup) |
| Scroll | Zoom |
| `F` | Interact |
| `P` | Pet nearby squishy |
| `I` | Bag · `C` album · `U` upgrades · `H` help |
| Sleep / `N` | Next day |
| `Esc` | Close menu |

## Game loop

1. **Workshop** — spend coins + materials to craft a new squishy (first is free).
2. **Breeding Pen** — pick two happy parents; baby mixes traits (mutations possible).
3. **Gift Stall** — send extras to a new home, or fill **today's order**.
4. **Pasture** — gather free materials; friends wander and bounce.
5. **Album** — collect stamps for species × color × pattern combos.
6. **Upgrades** — better buildings, rarer crafts, more capacity.
7. **Favorites ⭐** — lock friends so they can't leave the farm.

Rarity climbs with **rainbow** color, **sparkle** / **hearts** / **swirls** patterns, and **ultra** softness. New buns: **Foxy**, **Hoot**, **Oink**.

Day/night cycles gently in real time; **Sleep** advances the farm day.

## Profiles

- **Play** tab: one-tap name, no password (great for kids).
- Optional **Password** / locked accounts for siblings on one machine.

## Settings

- Sound on/off (procedural SFX)
- Graphics: pretty (bloom + shadows) or simple (faster on tablets)

## Tech

- Vite + TypeScript
- Three.js (3rd-person 3D farm)
- Local profiles (optional SHA-256 password hash, machine-only)
- Autosave ~15s + on hide/exit

## Build

```bash
npm run build
npm run preview
```
