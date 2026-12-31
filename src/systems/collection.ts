import {
  ALBUM_MILESTONES,
  collectionKey,
  COLOR_LABEL,
  COLOR_LIST,
  PATTERN_LABEL,
  PATTERN_LIST,
  SPECIES_EMOJI,
  SPECIES_LABEL,
  SPECIES_LIST,
  SPECIES_MASTERY_TIERS,
} from '../data/catalog';
import type { Account, Species, SquishyTraits } from '../data/types';
import { saveAccount } from './account';

export function ensureCollection(account: Account): string[] {
  if (!Array.isArray(account.farm.collection)) {
    account.farm.collection = [];
  }
  return account.farm.collection;
}

/** Record a stamp; returns true if new discovery. */
export function discoverTraits(
  account: Account,
  traits: SquishyTraits,
  skipSave = false,
): boolean {
  const key = collectionKey(traits);
  const col = ensureCollection(account);
  if (col.includes(key)) return false;
  col.push(key);
  if (!skipSave) saveAccount(account);
  return true;
}

export type AlbumMilestoneReward = {
  count: number;
  coins: number;
  materials: number;
  label: string;
};

/** Award newly crossed album milestones once and persist claimed counts. */
export function checkAlbumMilestones(
  account: Account,
  skipSave = false,
): AlbumMilestoneReward[] {
  const found = ensureCollection(account).length;
  if (!Array.isArray(account.farm.albumMilestones)) {
    account.farm.albumMilestones = [];
  }
  const claimed = account.farm.albumMilestones;
  const awarded: AlbumMilestoneReward[] = [];
  for (const m of ALBUM_MILESTONES) {
    if (found >= m.count && !claimed.includes(m.count)) {
      claimed.push(m.count);
      account.farm.coins += m.coins;
      account.farm.materials += m.materials;
      awarded.push({
        count: m.count,
        coins: m.coins,
        materials: m.materials,
        label: m.label,
      });
    }
  }
  if (awarded.length > 0 && !skipSave) {
    saveAccount(account);
  }
  return awarded;
}

export function syncCollectionFromFarm(account: Account): void {
  const col = ensureCollection(account);
  let changed = false;
  for (const s of account.farm.squishies) {
    const key = collectionKey(s.traits);
    if (!col.includes(key)) {
      col.push(key);
      changed = true;
    }
  }
  if (changed) saveAccount(account);
}

export function collectionStats(account: Account): {
  found: number;
  total: number;
  percent: number;
} {
  const found = ensureCollection(account).length;
  const total = SPECIES_LIST.length * COLOR_LIST.length * PATTERN_LIST.length;
  return {
    found,
    total,
    percent: Math.min(100, Math.round((found / Math.max(1, total)) * 100)),
  };
}

export function formatStamp(key: string): {
  species: string;
  color: string;
  pattern: string;
  emoji: string;
} {
  const [sp, col, pat] = key.split('|');
  const species = (sp ?? 'blob') as keyof typeof SPECIES_LABEL;
  const color = (col ?? 'pink') as keyof typeof COLOR_LABEL;
  const pattern = (pat ?? 'solid') as keyof typeof PATTERN_LABEL;
  return {
    species: SPECIES_LABEL[species] ?? sp ?? '?',
    color: COLOR_LABEL[color] ?? col ?? '?',
    pattern: PATTERN_LABEL[pattern] ?? pat ?? '?',
    emoji: SPECIES_EMOJI[species] ?? '🥟',
  };
}

export function speciesMastery(
  account: Account,
  species: Species,
): {
  found: number;
  total: number;
  medalEmoji: string;
  medalLabel: string;
  nextTarget: number | null;
} {
  const col = ensureCollection(account);
  const prefix = `${species}|`;
  let found = 0;
  for (const key of col) {
    if (key.startsWith(prefix)) found++;
  }
  const total = COLOR_LIST.length * PATTERN_LIST.length;
  let medalEmoji = '';
  let medalLabel = '';
  let nextTarget: number | null = SPECIES_MASTERY_TIERS[0].count;
  for (const tier of SPECIES_MASTERY_TIERS) {
    if (found >= tier.count) {
      medalEmoji = tier.emoji;
      medalLabel = tier.label;
      nextTarget = null;
    } else if (nextTarget === null || tier.count < nextTarget) {
      nextTarget = tier.count;
    }
  }
  return { found, total, medalEmoji, medalLabel, nextTarget };
}

export { collectionKey };
