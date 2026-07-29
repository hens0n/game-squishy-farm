# Squishy Farm

A cozy **local** 3rd-person farm game for kids: create an account, craft squishy toys, breed them for rare traits, and grow your farm.

Everything runs in the browser on your computer. Accounts and saves use **localStorage** — no server, no cloud.

## Play

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

## Controls

| Key | Action |
|-----|--------|
| `W A S D` / arrows | Walk |
| `Q` / `E` | Rotate camera |
| Scroll | Zoom |
| `F` | Interact (Workshop, Breeding Pen, Market, Pasture) |
| `P` | Pet nearby squishy |
| `I` | Inventory |
| `U` | Upgrades |
| `H` | Help |
| `N` | Next day |
| `Esc` | Close menu |

## Game loop

1. **Workshop** — spend coins + materials to craft a new squishy.
2. **Breeding Pen** — pick two parents; the baby mixes traits (mutations possible).
3. **Market** — sell extras for coins.
4. **Pasture** — gather free materials; squishies wander and bounce.
5. **Upgrades** — improve buildings, rarer crafts, more capacity.

Rarity climbs with **rainbow** color, **sparkle** pattern, and **ultra** softness.

## Tech

- Vite + TypeScript
- Three.js (3rd-person 3D farm)
- Local accounts (SHA-256 password hash, machine-only)

## Build

```bash
npm run build
npm run preview
```
