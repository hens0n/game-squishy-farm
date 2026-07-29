import {
  breedCost,
  craftCost,
  sellValue,
  UPGRADE_COSTS,
  ZONE_DEFS,
} from '../data/catalog';
import type { Account, FarmState, Squishy } from '../data/types';
import { breedTraits, createSquishy, randomTraits } from './genetics';
import { saveAccount } from './account';

export function getZoneAt(x: number, z: number) {
  for (const zone of ZONE_DEFS) {
    const dx = x - zone.x;
    const dz = z - zone.z;
    if (dx * dx + dz * dz <= zone.radius * zone.radius) return zone;
  }
  return null;
}

export function canCraft(farm: FarmState): { ok: true } | { ok: false; reason: string } {
  if (farm.squishies.length >= farm.maxSquishies) {
    return { ok: false, reason: 'Farm is full! Sell some or upgrade capacity.' };
  }
  const cost = craftCost(farm.workshopLevel);
  if (farm.coins < cost.coins) {
    return { ok: false, reason: `Need ${cost.coins} coins.` };
  }
  if (farm.materials < cost.materials) {
    return { ok: false, reason: `Need ${cost.materials} materials.` };
  }
  return { ok: true };
}

export function craftSquishy(account: Account): { ok: true; squishy: Squishy } | { ok: false; reason: string } {
  const firstCraft = account.farm.totalCrafted === 0 && account.farm.squishies.length === 0;
  if (!firstCraft) {
    const check = canCraft(account.farm);
    if (!check.ok) return check;
    const cost = craftCost(account.farm.workshopLevel);
    account.farm.coins -= cost.coins;
    account.farm.materials -= cost.materials;
  }
  const traits = randomTraits(account.farm.workshopLevel);
  // First friend is always a friendly blob so kids get a clear win
  if (firstCraft) {
    traits.species = 'blob';
    traits.color = 'pink';
    traits.pattern = 'solid';
    traits.softness = 'super';
  }
  const squishy = createSquishy(traits, {
    name: firstCraft ? 'Squish' : undefined,
    generation: 1,
    x: -12 + (Math.random() - 0.5) * 3,
    z: -8 + (Math.random() - 0.5) * 3,
  });
  account.farm.squishies.push(squishy);
  account.farm.totalCrafted += 1;
  saveAccount(account);
  return { ok: true, squishy };
}

export function canBreed(
  farm: FarmState,
  idA: string,
  idB: string,
): { ok: true } | { ok: false; reason: string } {
  if (idA === idB) return { ok: false, reason: 'Pick two different squishies.' };
  const a = farm.squishies.find((s) => s.id === idA);
  const b = farm.squishies.find((s) => s.id === idB);
  if (!a || !b) return { ok: false, reason: 'Squishy not found.' };
  if (farm.squishies.length >= farm.maxSquishies) {
    return { ok: false, reason: 'Farm is full!' };
  }
  const cost = breedCost(farm.penLevel);
  if (farm.coins < cost) return { ok: false, reason: `Need ${cost} coins to breed.` };
  return { ok: true };
}

export function breedSquishies(
  account: Account,
  idA: string,
  idB: string,
): { ok: true; baby: Squishy } | { ok: false; reason: string } {
  const check = canBreed(account.farm, idA, idB);
  if (!check.ok) return check;
  const a = account.farm.squishies.find((s) => s.id === idA)!;
  const b = account.farm.squishies.find((s) => s.id === idB)!;
  const cost = breedCost(account.farm.penLevel);
  account.farm.coins -= cost;
  const traits = breedTraits(a.traits, b.traits);
  const baby = createSquishy(traits, {
    generation: Math.max(a.generation, b.generation) + 1,
    parentIds: [a.id, b.id],
    x: 12 + (Math.random() - 0.5) * 3,
    z: -8 + (Math.random() - 0.5) * 3,
  });
  // Parents get happier from breeding
  a.happiness = Math.min(100, a.happiness + 5);
  b.happiness = Math.min(100, b.happiness + 5);
  account.farm.squishies.push(baby);
  account.farm.totalBred += 1;
  saveAccount(account);
  return { ok: true, baby };
}

export function sellSquishy(
  account: Account,
  id: string,
): { ok: true; earned: number } | { ok: false; reason: string } {
  const idx = account.farm.squishies.findIndex((s) => s.id === id);
  if (idx < 0) return { ok: false, reason: 'Squishy not found.' };
  if (account.farm.squishies.length <= 1) {
    return { ok: false, reason: 'Keep at least one squishy on the farm!' };
  }
  const [sold] = account.farm.squishies.splice(idx, 1);
  const earned = sellValue(sold!.traits, sold!.generation);
  account.farm.coins += earned;
  account.farm.totalSold += 1;
  // Selling gives a few materials back as "parts"
  account.farm.materials += 1;
  saveAccount(account);
  return { ok: true, earned };
}

export function petSquishy(account: Account, id: string): boolean {
  const s = account.farm.squishies.find((sq) => sq.id === id);
  if (!s) return false;
  s.happiness = Math.min(100, s.happiness + 8);
  // Happy squishies occasionally drop materials
  if (s.happiness >= 90 && Math.random() < 0.25) {
    account.farm.materials += 1;
  }
  saveAccount(account);
  return true;
}

export function gatherMaterials(account: Account): number {
  // Free materials near pasture — small cooldown handled by UI
  const amount = 1 + Math.floor(Math.random() * account.farm.pastureLevel);
  account.farm.materials += amount;
  saveAccount(account);
  return amount;
}

type UpgradeKind = 'workshop' | 'pen' | 'pasture' | 'capacity';

export function upgradeCost(farm: FarmState, kind: UpgradeKind): number | null {
  const levels: Record<UpgradeKind, number> = {
    workshop: farm.workshopLevel,
    pen: farm.penLevel,
    pasture: farm.pastureLevel,
    capacity: Math.max(0, farm.maxSquishies - 6), // 0-based steps from base 6
  };
  const costs = UPGRADE_COSTS[kind];
  const level = levels[kind];
  if (kind === 'capacity') {
    const step = farm.maxSquishies - 6;
    if (step >= costs.length - 1) return null;
    return costs[step + 1] ?? null;
  }
  if (level >= costs.length - 1 || level >= 3) return null;
  return costs[level + 1] ?? null;
}

export function upgradeFarm(
  account: Account,
  kind: UpgradeKind,
): { ok: true } | { ok: false; reason: string } {
  const cost = upgradeCost(account.farm, kind);
  if (cost === null) return { ok: false, reason: 'Already max level!' };
  if (account.farm.coins < cost) return { ok: false, reason: `Need ${cost} coins.` };
  account.farm.coins -= cost;
  if (kind === 'workshop') account.farm.workshopLevel += 1;
  if (kind === 'pen') account.farm.penLevel += 1;
  if (kind === 'pasture') account.farm.pastureLevel += 1;
  if (kind === 'capacity') account.farm.maxSquishies += 2;
  saveAccount(account);
  return { ok: true };
}

export function tickDay(account: Account): void {
  account.farm.day += 1;
  for (const s of account.farm.squishies) {
    s.age += 1;
    s.happiness = Math.max(20, s.happiness - 2);
  }
  // Daily materials from pasture
  account.farm.materials += account.farm.pastureLevel;
  saveAccount(account);
}

export function renameSquishy(account: Account, id: string, name: string): boolean {
  const s = account.farm.squishies.find((sq) => sq.id === id);
  if (!s) return false;
  const clean = name.trim().slice(0, 16);
  if (clean.length < 1) return false;
  s.name = clean;
  saveAccount(account);
  return true;
}
