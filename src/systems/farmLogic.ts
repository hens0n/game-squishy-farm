import {
  ACCESSORIES,
  BASE_SQUISHY_CAPACITY,
  breedCost,
  CRAFT_MIXINS,
  craftCost,
  sellValue,
  UPGRADE_COSTS,
  WEATHER_LIST,
  ZONE_DEFS,
} from '../data/catalog';
import type { AccessoryId, Account, CraftMixinId, FarmState, Squishy, WeatherId } from '../data/types';
import { breedTraits, createSquishy, randomTraits } from './genetics';
import { saveAccount } from './account';
import { checkAlbumMilestones, discoverTraits, type AlbumMilestoneReward } from './collection';
import {
  ensureDailyGoals,
  ensureQuests,
  markQuest,
  onCrafted,
  recordDailyGoal,
} from './quests';
import { refreshOrderIfStale } from './orders';

const GATHER_COOLDOWN_MS = 3000;
const PET_BONUS_COOLDOWN_MS = 1500;
const SLEEP_COOLDOWN_MS = 1500;

const lastPetBonusAt = new Map<string, number>();
const lastSleepAtByUser = new Map<string, number>();

export function getZoneAt(x: number, z: number) {
  for (const zone of ZONE_DEFS) {
    const dx = x - zone.x;
    const dz = z - zone.z;
    if (dx * dx + dz * dz <= zone.radius * zone.radius) return zone;
  }
  return null;
}

export function mixinExtraMaterials(mixin: CraftMixinId = 'none'): number {
  return CRAFT_MIXINS.find((m) => m.id === mixin)?.extraMaterials ?? 0;
}

export function canCraft(
  farm: FarmState,
  mixin: CraftMixinId = 'none',
): { ok: true } | { ok: false; reason: string } {
  if (farm.squishies.length >= farm.maxSquishies) {
    return { ok: false, reason: 'Farm is full! Send some to a new home or upgrade capacity.' };
  }
  const cost = craftCost(farm.workshopLevel);
  const totalMaterials = cost.materials + mixinExtraMaterials(mixin);
  if (farm.coins < cost.coins) {
    return { ok: false, reason: `Need ${cost.coins} coins.` };
  }
  if (farm.materials < totalMaterials) {
    return { ok: false, reason: `Need ${totalMaterials} materials.` };
  }
  return { ok: true };
}

export function craftSquishy(
  account: Account,
  mixin: CraftMixinId = 'none',
):
  | {
      ok: true;
      squishy: Squishy;
      newStamp: boolean;
      questStep?: string;
      questRewards?: { coins: number; materials: number };
      milestones?: AlbumMilestoneReward[];
    }
  | { ok: false; reason: string } {
  ensureQuests(account);
  const firstCraft = account.farm.totalCrafted === 0 && account.farm.squishies.length === 0;
  if (!firstCraft) {
    const check = canCraft(account.farm, mixin);
    if (!check.ok) return check;
    const cost = craftCost(account.farm.workshopLevel);
    account.farm.coins -= cost.coins;
    account.farm.materials -= cost.materials + mixinExtraMaterials(mixin);
  }
  const traits = randomTraits(account.farm.workshopLevel, firstCraft ? 'none' : mixin);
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
    x: -10.5 + (Math.random() - 0.5) * 3,
    z: -4.5 + (Math.random() - 0.5) * 2.5,
  });
  if (firstCraft) squishy.favorite = true;
  account.farm.squishies.push(squishy);
  account.farm.totalCrafted += 1;

  const newStamp = discoverTraits(account, squishy.traits, true);
  if (newStamp) recordDailyGoal(account, 'stamp', 1, true);
  const milestones = checkAlbumMilestones(account, true);
  const quest = onCrafted(account, true);
  saveAccount(account);

  return {
    ok: true,
    squishy,
    newStamp,
    questStep: quest.newlyCompleted ? quest.step : undefined,
    questRewards: quest.newlyCompleted
      ? { coins: quest.rewardCoins, materials: quest.rewardMaterials }
      : undefined,
    milestones: milestones.length ? milestones : undefined,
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
):
  | {
      ok: true;
      baby: Squishy;
      newStamp: boolean;
      questRewards?: { coins: number; materials: number };
      milestones?: AlbumMilestoneReward[];
    }
  | { ok: false; reason: string } {
  const check = canBreed(account.farm, idA, idB);
  if (!check.ok) return check;
  const a = account.farm.squishies.find((s) => s.id === idA)!;
  const b = account.farm.squishies.find((s) => s.id === idB)!;
  const cost = breedCost(account.farm.penLevel);
  account.farm.coins -= cost;
  const traits = breedTraits(a.traits, b.traits, account.farm.penLevel);
  const baby = createSquishy(traits, {
    generation: Math.max(a.generation, b.generation) + 1,
    parentIds: [a.id, b.id],
    x: 11.5 + (Math.random() - 0.5) * 3,
    z: -4.8 + (Math.random() - 0.5) * 2.5,
  });
  // Parents get happier from breeding
  a.happiness = Math.min(100, a.happiness + 5);
  b.happiness = Math.min(100, b.happiness + 5);
  account.farm.squishies.push(baby);
  account.farm.totalBred += 1;

  const newStamp = discoverTraits(account, baby.traits, true);
  if (newStamp) recordDailyGoal(account, 'stamp', 1, true);
  const milestones = checkAlbumMilestones(account, true);
  const quest = markQuest(account, 'breed', true);
  saveAccount(account);

  return {
    ok: true,
    baby,
    newStamp,
    questRewards: quest.newlyCompleted
      ? { coins: quest.rewardCoins, materials: quest.rewardMaterials }
      : undefined,
    milestones: milestones.length ? milestones : undefined,
  };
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
  if (account.farm.carriedSquishyId === id) {
    account.farm.carriedSquishyId = null;
  }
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

export function petSquishy(
  account: Account,
  id: string,
): { ok: boolean; bonusMaterial: boolean; happiness: number } {
  const s = account.farm.squishies.find((sq) => sq.id === id);
  if (!s) return { ok: false, bonusMaterial: false, happiness: 0 };
  s.happiness = Math.min(100, s.happiness + 8);
  let bonusMaterial = false;
  const now = Date.now();
  const bonusKey = `${account.username}:${id}`;
  const lastBonus = lastPetBonusAt.get(bonusKey) ?? 0;
  // Happy squishies occasionally drop bonus fluff (brief per-account+squishy cooldown prevents spam printing)
  if (s.happiness >= 85 && now - lastBonus >= PET_BONUS_COOLDOWN_MS && Math.random() < 0.25) {
    account.farm.materials += 1;
    lastPetBonusAt.set(bonusKey, now);
    bonusMaterial = true;
  }
  recordDailyGoal(account, 'pet', 1, true);
  markQuest(account, 'pet', true);
  saveAccount(account);
  return { ok: true, bonusMaterial, happiness: s.happiness };
}

export function gatherMaterials(
  account: Account,
): { ok: true; amount: number } | { ok: false; reason: string; waitMs: number } {
  const now = Date.now();
  const last = account.farm.lastGatherAt ?? 0;
  const elapsed = now - last;
  if (elapsed < GATHER_COOLDOWN_MS) {
    const waitMs = GATHER_COOLDOWN_MS - elapsed;
    return { ok: false, reason: 'Fluff is growing back — wait a moment!', waitMs };
  }
  account.farm.lastGatherAt = now;
  const amount = 1 + Math.floor(Math.random() * Math.max(1, account.farm.pastureLevel));
  account.farm.materials += amount;
  recordDailyGoal(account, 'gather', 1, true);
  markQuest(account, 'gather', true);
  saveAccount(account);
  return { ok: true, amount };
}

type UpgradeKind = 'workshop' | 'pen' | 'pasture' | 'capacity';

export function upgradeCost(farm: FarmState, kind: UpgradeKind): number | null {
  const costs = UPGRADE_COSTS[kind];
  if (kind === 'capacity') {
    const step = Math.max(0, Math.floor((farm.maxSquishies - BASE_SQUISHY_CAPACITY) / 2));
    if (step >= costs.length - 1) return null;
    return costs[step + 1] ?? null;
  }
  const level =
    kind === 'workshop'
      ? farm.workshopLevel
      : kind === 'pen'
        ? farm.penLevel
        : farm.pastureLevel;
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

export function collectMeadowFluff(account: Account): { amount: number } {
  const amount = 1 + (Math.random() < 0.25 * Math.max(0, account.farm.pastureLevel - 1) ? 1 : 0);
  account.farm.materials += amount;
  recordDailyGoal(account, 'gather', 1, true);
  markQuest(account, 'gather', true);
  saveAccount(account);
  return { amount };
}

export function feedTreatToSquishy(
  account: Account,
  id: string,
): { ok: boolean; happiness: number; bonusCoin: number } {
  const s = account.farm.squishies.find((sq) => sq.id === id);
  if (!s) return { ok: false, happiness: 0, bonusCoin: 0 };
  s.happiness = Math.min(100, s.happiness + 12);
  const bonusCoin = s.happiness >= 90 ? 2 : 1;
  account.farm.coins += bonusCoin;
  recordDailyGoal(account, 'pet', 1, true);
  markQuest(account, 'pet', true);
  saveAccount(account);
  return { ok: true, happiness: s.happiness, bonusCoin };
}

export function isAccessoryUnlocked(account: Account, accessory: AccessoryId): boolean {
  const def = ACCESSORIES.find((a) => a.id === accessory);
  if (!def) return false;
  return (account.farm.collection?.length ?? 0) >= def.unlockStamps;
}

export function equipAccessory(
  account: Account,
  squishyId: string,
  accessory: AccessoryId,
): { ok: true } | { ok: false; reason: string } {
  const s = account.farm.squishies.find((sq) => sq.id === squishyId);
  if (!s) return { ok: false, reason: 'Friend not found.' };
  if (!isAccessoryUnlocked(account, accessory)) {
    const def = ACCESSORIES.find((a) => a.id === accessory);
    return { ok: false, reason: `Unlock at ${def?.unlockStamps ?? 0} album stamps!` };
  }
  s.accessory = accessory;
  saveAccount(account);
  return { ok: true };
}

export function setCarriedSquishy(account: Account, squishyId: string | null): void {
  if (squishyId && !account.farm.squishies.some((s) => s.id === squishyId)) {
    account.farm.carriedSquishyId = null;
  } else {
    account.farm.carriedSquishyId = squishyId;
  }
  saveAccount(account);
}

export function tickDay(account: Account): boolean {
  const now = Date.now();
  const prevSleep = lastSleepAtByUser.get(account.username) ?? 0;
  if (now - prevSleep < SLEEP_COOLDOWN_MS) return false;
  lastSleepAtByUser.set(account.username, now);
  account.farm.day += 1;
  // Jump toward morning of next day
  account.farm.timeOfDay = 0.25;
  // Roll cozy weather for the new day (higher chance of magical weather than pure sunny!)
  const weatherWeights: WeatherId[] = ['sunny', 'sunny', 'petals', 'petals', 'rainbow', 'starfall'];
  const nextWeather = weatherWeights[Math.floor(Math.random() * weatherWeights.length)] ?? WEATHER_LIST[0]!;
  account.farm.weather = nextWeather;
  for (const s of account.farm.squishies) {
    s.age += 1;
    s.happiness = Math.max(20, s.happiness - 2);
  }
  // Daily materials from pasture — happier farm earns a little more (capped cleanly)
  const avgHappy =
    account.farm.squishies.reduce((a, s) => a + s.happiness, 0) /
    Math.max(1, account.farm.squishies.length);
  const bonus = avgHappy >= 80 ? 1 : 0;
  account.farm.materials += Math.min(8, account.farm.pastureLevel + bonus);
  refreshOrderIfStale(account, true);
  ensureDailyGoals(account);
  saveAccount(account);
  return true;
}

export function advanceTimeOfDay(account: Account, dtHours: number): void {
  account.farm.timeOfDay = (((account.farm.timeOfDay + dtHours) % 1) + 1) % 1;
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
  return farm.squishies.reduce((a, s) => a + s.happiness, 0) / farm.squishies.length;
}
