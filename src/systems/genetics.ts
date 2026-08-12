import {
  COLOR_LIST,
  NAME_PREFIXES,
  NAME_SUFFIXES,
  PATTERN_LIST,
  SIZE_LIST,
  SOFTNESS_LIST,
  SPECIES_LIST,
} from '../data/catalog';
import type { Squishy, SquishyTraits } from '../data/types';

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function chance(p: number): boolean {
  return Math.random() < p;
}

function uid(): string {
  return `sq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function randomName(): string {
  return `${pick(NAME_PREFIXES)}${pick(NAME_SUFFIXES)}`;
}

export function randomTraits(workshopLevel: number): SquishyTraits {
  // Higher workshop = better chance of rare traits
  const rareBoost = 0.04 * workshopLevel;
  // Rainbow is rare; everything else (incl. new colors) rolls freely
  const commonColors = COLOR_LIST.filter((c) => c !== 'rainbow');
  let color: SquishyTraits['color'] = pick(commonColors);
  if (chance(0.03 + rareBoost)) color = 'rainbow';

  const commonPatterns = PATTERN_LIST.filter((p) => p !== 'sparkle');
  let pattern: SquishyTraits['pattern'] = pick(commonPatterns);
  if (chance(0.08 + rareBoost)) pattern = 'sparkle';
  else if (chance(0.12 + rareBoost * 0.5)) pattern = pick(['hearts', 'swirls'] as const);
  else if (chance(0.25)) pattern = pick(['spots', 'stripes'] as const);

  let softness: SquishyTraits['softness'] = 'squishy';
  if (chance(0.05 + rareBoost)) softness = 'ultra';
  else if (chance(0.2 + rareBoost)) softness = 'super';

  return {
    species: pick(SPECIES_LIST),
    color,
    pattern,
    size: pick(SIZE_LIST),
    softness,
  };
}

function inheritTrait<T>(a: T, b: T, mutatePool: readonly T[], mutateRate: number): T {
  if (chance(mutateRate)) return pick(mutatePool);
  return chance(0.5) ? a : b;
}

export function breedTraits(parentA: SquishyTraits, parentB: SquishyTraits): SquishyTraits {
  const color = inheritTrait(parentA.color, parentB.color, COLOR_LIST, 0.08);
  // Rainbow chance if either parent is rainbow
  let finalColor = color;
  if (
    (parentA.color === 'rainbow' || parentB.color === 'rainbow') &&
    chance(0.35)
  ) {
    finalColor = 'rainbow';
  } else if (chance(0.04)) {
    finalColor = 'rainbow';
  }

  return {
    species: inheritTrait(parentA.species, parentB.species, SPECIES_LIST, 0.1),
    color: finalColor,
    pattern: inheritTrait(parentA.pattern, parentB.pattern, PATTERN_LIST, 0.12),
    size: inheritTrait(parentA.size, parentB.size, SIZE_LIST, 0.1),
    softness: inheritTrait(parentA.softness, parentB.softness, SOFTNESS_LIST, 0.1),
  };
}

export function createSquishy(
  traits: SquishyTraits,
  opts: {
    name?: string;
    generation?: number;
    parentIds?: [string | null, string | null];
    x?: number;
    z?: number;
  } = {},
): Squishy {
  const angle = Math.random() * Math.PI * 2;
  const dist = 2 + Math.random() * 6;
  return {
    id: uid(),
    name: opts.name ?? randomName(),
    traits,
    happiness: 70 + Math.floor(Math.random() * 25),
    age: 0,
    generation: opts.generation ?? 1,
    parentIds: opts.parentIds ?? [null, null],
    createdAt: Date.now(),
    x: opts.x ?? Math.cos(angle) * dist,
    z: opts.z ?? -16 + Math.sin(angle) * dist * 0.5,
  };
}

export function describeTraits(t: SquishyTraits): string {
  return `${t.size} ${t.softness} ${t.color} ${t.pattern} ${t.species}`;
}
