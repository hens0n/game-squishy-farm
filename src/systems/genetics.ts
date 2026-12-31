import {
  COLOR_LIST,
  NAME_PREFIXES,
  NAME_SUFFIXES,
  SIZE_LIST,
  SOFTNESS_LIST,
  SPECIES_LIST,
} from '../data/catalog';
import type { ColorId, PatternId, SoftnessId, Squishy, SquishyTraits } from '../data/types';

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function chance(p: number): boolean {
  return Math.random() < p;
}

function uid(): string {
  return `sq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const COMMON_COLORS: readonly ColorId[] = COLOR_LIST.filter((c) => c !== 'rainbow');
const COMMON_PATTERNS: readonly PatternId[] = ['spots', 'stripes'];
const RARE_PATTERNS: readonly PatternId[] = ['hearts', 'swirls'];

export function randomName(): string {
  return `${pick(NAME_PREFIXES)}${pick(NAME_SUFFIXES)}`;
}

export function randomTraits(workshopLevel: number): SquishyTraits {
  const lvl = Math.max(1, workshopLevel);
  const boost = (lvl - 1) * 0.035;

  // Color: rainbow is rare and scales smoothly with workshop level
  const rainbowChance = Math.min(0.16, 0.025 + boost * 0.85);
  const color: ColorId = chance(rainbowChance) ? 'rainbow' : pick(COMMON_COLORS);

  // Pattern: single cumulative roll — solid common, spots/stripes uncommon,
  // hearts/swirls rarer, sparkle rarest (climbing smoothly with workshopLevel).
  const pSparkle = Math.min(0.16, 0.03 + boost * 0.9);
  const pHeartsSwirls = Math.min(0.26, 0.1 + boost * 0.75);
  const pSpotsStripes = 0.28;
  const patRoll = Math.random();
  let pattern: PatternId;
  if (patRoll < pSparkle) {
    pattern = 'sparkle';
  } else if (patRoll < pSparkle + pHeartsSwirls) {
    pattern = pick(RARE_PATTERNS);
  } else if (patRoll < pSparkle + pHeartsSwirls + pSpotsStripes) {
    pattern = pick(COMMON_PATTERNS);
  } else {
    pattern = 'solid';
  }

  // Softness: single cumulative roll
  const pUltra = Math.min(0.24, 0.04 + boost * 1.1);
  const pSuper = Math.min(0.45, 0.22 + boost * 1.0);
  const softRoll = Math.random();
  let softness: SoftnessId = 'squishy';
  if (softRoll < pUltra) {
    softness = 'ultra';
  } else if (softRoll < pUltra + pSuper) {
    softness = 'super';
  }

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

function rollSoftnessBreed(a: SoftnessId, b: SoftnessId, bonus: number): SoftnessId {
  if (a === 'ultra' && b === 'ultra') {
    return chance(Math.min(0.92, 0.75 + bonus * 0.8)) ? 'ultra' : 'super';
  }
  if (a === 'super' && b === 'super') {
    const r = Math.random();
    if (r < Math.min(0.42, 0.22 + bonus * 1.6)) return 'ultra';
    if (r < 0.82) return 'super';
    return 'squishy';
  }
  if (
    (a === 'ultra' && b === 'super') ||
    (a === 'super' && b === 'ultra')
  ) {
    const r = Math.random();
    if (r < Math.min(0.6, 0.42 + bonus)) return 'ultra';
    if (r < 0.92) return 'super';
    return 'squishy';
  }
  if (a === 'ultra' || b === 'ultra') {
    const r = Math.random();
    if (r < Math.min(0.38, 0.22 + bonus)) return 'ultra';
    if (r < 0.7) return 'super';
    return 'squishy';
  }
  if (a === 'super' || b === 'super') {
    const r = Math.random();
    if (r < Math.min(0.18, 0.06 + bonus * 0.8)) return 'ultra';
    if (r < Math.min(0.7, 0.5 + bonus)) return 'super';
    return 'squishy';
  }
  // Both squishy
  const r = Math.random();
  if (r < Math.min(0.1, 0.02 + bonus * 0.6)) return 'ultra';
  if (r < Math.min(0.38, 0.18 + bonus * 1.3)) return 'super';
  return 'squishy';
}

export function breedTraits(
  parentA: SquishyTraits,
  parentB: SquishyTraits,
  penLevel = 1,
): SquishyTraits {
  const lvl = Math.max(1, penLevel);
  const bonus = (lvl - 1) * 0.04;

  // Color — single clean rainbow resolution (no double roll!)
  const aRainbow = parentA.color === 'rainbow';
  const bRainbow = parentB.color === 'rainbow';
  let color: ColorId;
  if (aRainbow && bRainbow) {
    color = chance(Math.min(0.88, 0.7 + bonus)) ? 'rainbow' : pick(COMMON_COLORS);
  } else if (aRainbow || bRainbow) {
    if (chance(Math.min(0.55, 0.34 + bonus * 1.5))) {
      color = 'rainbow';
    } else {
      const other = aRainbow ? parentB.color : parentA.color;
      color = chance(0.08 + bonus) ? pick(COMMON_COLORS) : other;
    }
  } else {
    color = chance(Math.min(0.16, 0.03 + bonus * 0.85))
      ? 'rainbow'
      : inheritTrait(parentA.color, parentB.color, COMMON_COLORS, 0.08 + bonus * 0.8);
  }

  // Pattern — preserve rare sparkle nicely, scale mutations with penLevel
  let pattern: PatternId;
  if (parentA.pattern === 'sparkle' && parentB.pattern === 'sparkle') {
    pattern = chance(Math.min(0.82, 0.65 + bonus)) ? 'sparkle' : pick(RARE_PATTERNS);
  } else if (chance(0.1 + bonus)) {
    const r = Math.random();
    if (r < 0.14 + bonus * 0.8) pattern = 'sparkle';
    else if (r < 0.42 + bonus * 0.6) pattern = pick(RARE_PATTERNS);
    else if (r < 0.76) pattern = pick(COMMON_PATTERNS);
    else pattern = 'solid';
  } else {
    pattern = chance(0.5) ? parentA.pattern : parentB.pattern;
  }

  const softness = rollSoftnessBreed(parentA.softness, parentB.softness, bonus);
  const size = inheritTrait(parentA.size, parentB.size, SIZE_LIST, 0.1 + bonus * 0.4);
  const species = inheritTrait(parentA.species, parentB.species, SPECIES_LIST, 0.1 + bonus * 0.75);

  return {
    species,
    color,
    pattern,
    size,
    softness,
  };
}

function randomMeadowPoint(): { x: number; z: number } {
  for (let i = 0; i < 20; i++) {
    const x = -8 + Math.random() * 16;
    const z = -5 + Math.random() * 11;
    // Keep clear of cottage/porch and north pond
    if (Math.hypot(x, z - 2) < 3.6) continue;
    if (Math.hypot(x, z + 16) < 5.5) continue;
    return { x, z };
  }
  return { x: -5.2, z: 2.2 };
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
  const spot = randomMeadowPoint();
  return {
    id: uid(),
    name: opts.name ?? randomName(),
    traits,
    happiness: 70 + Math.floor(Math.random() * 25),
    age: 0,
    generation: opts.generation ?? 1,
    parentIds: opts.parentIds ?? [null, null],
    createdAt: Date.now(),
    x: opts.x ?? spot.x,
    z: opts.z ?? spot.z,
  };
}

export function describeTraits(t: SquishyTraits): string {
  return `${t.size} ${t.softness} ${t.color} ${t.pattern} ${t.species}`;
}

export { SOFTNESS_LIST };
