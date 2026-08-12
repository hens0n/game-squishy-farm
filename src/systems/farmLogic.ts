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
import { discoverTraits } from './collection';
import { onCrafted, markQuest, ensureQuests } from './quests';
import { refreshOrderIfStale } from './orders';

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
    return { ok: false, reason: 'Farm is full! Send some to a new home or upgrade capacity.' };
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

export function craftSquishy(
  account: Account,
): { ok: true; squishy: Squishy; newStamp: boolean; questStep?: string } | { ok: false; reason: string } {
  ensureQuests(account);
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
  if (firstCraft) squishy.favorite = true;
  account.farm.squishies.push(squishy);
  account.farm.totalCrafted += 1;
  const newStamp = discoverTraits(account, squishy.traits);
  const quest = onCrafted(account);
  saveAccount(account);
  return {
    ok: true,
    squishy,
    newStamp,
    questStep: quest.newlyCompleted ? quest.step : undefined,
  };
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
  if (a.happiness < 35 || b.happiness < 35) {
    return { ok: false, reason: 'Parents need more love first — pet them!' };
  }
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
): { ok: true; baby: Squishy; newStamp: boolean } | { ok: false; reason: string } {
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
  const newStamp = discoverTraits(account, baby.traits);
  markQuest(account, 'breed');
  saveAccount(account);
  return { ok: true, baby, newStamp };
}

export function sellSquishy(
  account: Account,
  id: string,
): { ok: true; earned: number } | { ok: false; reason: string } {
  const idx = account.farm.squishies.findIndex((s) => s.id === id);
  if (idx < 0) return { ok: false, reason: 'Friend not found.' };
  const sold = account.farm.squishies[idx]!;
  if (sold.favorite) {
    return { ok: false, reason: 'This friend is a favorite ⭐ — unlock them first.' };
  }
  if (account.farm.squishies.length <= 1) {
    return { ok: false, reason: 'Keep at least one friend on the farm!' };
  }
  account.farm.squishies.splice(idx, 1);
  const earned = sellValue(sold.traits, sold.generation);
  account.farm.coins += earned;
  account.farm.totalSold += 1;
  // Parts left behind as thank-you fluff
  account.farm.materials += 1;
  saveAccount(account);
  return { ok: true, earned };
}

export function toggleFavorite(account: Account, id: string): boolean {
  const s = account.farm.squishies.find((sq) => sq.id === id);
  if (!s) return false;
  s.favorite = !s.favorite;
  saveAccount(account);
  return true;
}

export function petSquishy(account: Account, id: string): boolean {
  const s = account.farm.squishies.find((sq) => sq.id === id);
  if (!s) return false;
  s.happiness = Math.min(100, s.happiness + 8);
  // Happy squishies occasionally drop materials
  if (s.happiness >= 90 && Math.random() < 0.25) {
    account.farm.materials += 1;
  }
  markQuest(account, 'pet');
  saveAccount(account);
  return true;
}

export function gatherMaterials(account: Account): number {
  const amount = 1 + Math.floor(Math.random() * account.farm.pastureLevel);
  account.farm.materials += amount;
  markQuest(account, 'gather');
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
  // Jump toward morning of next day
  account.farm.timeOfDay = 0.25;
  for (const s of account.farm.squishies) {
    s.age += 1;
    s.happiness = Math.max(20, s.happiness - 2);
  }
  // Daily materials from pasture — happier farm earns a little more
  const avgHappy =
    account.farm.squishies.reduce((a, s) => a + s.happiness, 0) /
    Math.max(1, account.farm.squishies.length);
  const bonus = avgHappy >= 80 ? 1 : 0;
  account.farm.materials += account.farm.pastureLevel + bonus;
  refreshOrderIfStale(account);
  saveAccount(account);
}

export function advanceTimeOfDay(account: Account, dtHours: number): void {
  account.farm.timeOfDay = (account.farm.timeOfDay + dtHours) % 1;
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

/** Average happiness of farm (0-100). */
export function farmHappiness(farm: FarmState): number {
  if (!farm.squishies.length) return 70;
  return (
    farm.squishies.reduce((a, s) => a + s.happiness, 0) / farm.squishies.length
  );
}
