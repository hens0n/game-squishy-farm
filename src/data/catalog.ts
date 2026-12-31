import type {
  AccessoryId,
  ColorId,
  CraftMixinId,
  FarmerStyle,
  PatternId,
  QuestStepDef,
  SizeId,
  SoftnessId,
  Species,
  SquishyTraits,
  WeatherId,
  ZoneDef,
} from './types';

export const SPECIES_LIST: readonly Species[] = [
  'blob',
  'bunny',
  'cat',
  'bear',
  'star',
  'fox',
  'owl',
  'pig',
] as const;

export const SPECIES_LABEL: Record<Species, string> = {
  blob: 'Bao',
  bunny: 'Bunny',
  cat: 'Kitty',
  bear: 'Bear',
  star: 'Star',
  fox: 'Foxy',
  owl: 'Hoot',
  pig: 'Oink',
};

export const SPECIES_EMOJI: Record<Species, string> = {
  blob: '🥟',
  bunny: '🐰',
  cat: '🐱',
  bear: '🐻',
  star: '⭐',
  fox: '🦊',
  owl: '🦉',
  pig: '🐷',
};

export const SPECIES_ART: Record<Species, string> = {
  blob: '',
  bunny: '',
  cat: '',
  bear: '',
  star: '',
  fox: '',
  owl: '',
  pig: '',
};

export const COLOR_LIST: readonly ColorId[] = [
  'pink',
  'mint',
  'lemon',
  'lavender',
  'sky',
  'peach',
  'cream',
  'rainbow',
] as const;

export const COLOR_LABEL: Record<ColorId, string> = {
  pink: 'Strawberry',
  mint: 'Mint',
  lemon: 'Lemon',
  lavender: 'Lavender',
  sky: 'Sky',
  peach: 'Peach',
  cream: 'Cream',
  rainbow: 'Rainbow',
};

export const COLOR_HEX: Record<ColorId, number> = {
  pink: 0xff9ec4,
  mint: 0x8ef2cf,
  lemon: 0xffe97a,
  lavender: 0xcfb0ff,
  sky: 0x90d8ff,
  peach: 0xffc099,
  cream: 0xfff0dc,
  rainbow: 0xffffff,
};

export const COLOR_CSS: Record<ColorId, string> = {
  pink: '#ff9ec4',
  mint: '#8ef2cf',
  lemon: '#ffe97a',
  lavender: '#cfb0ff',
  sky: '#90d8ff',
  peach: '#ffc099',
  cream: '#fff0dc',
  rainbow:
    'linear-gradient(135deg, #ff8ec8 0%, #ffe66d 28%, #7ef0c8 56%, #88d4ff 78%, #d2a6ff 100%)',
};

export const PATTERN_LIST: readonly PatternId[] = [
  'solid',
  'spots',
  'stripes',
  'hearts',
  'swirls',
  'sparkle',
] as const;

export const PATTERN_LABEL: Record<PatternId, string> = {
  solid: 'Smooth',
  spots: 'Polka Dots',
  stripes: 'Stripes',
  hearts: 'Hearts',
  swirls: 'Swirls',
  sparkle: 'Sparkle',
};

export const PATTERN_EMOJI: Record<PatternId, string> = {
  solid: '○',
  spots: '⠿',
  stripes: '▤',
  hearts: '💗',
  swirls: '🌀',
  sparkle: '✨',
};

export const SIZE_LIST: readonly SizeId[] = ['mini', 'regular', 'chonk'] as const;

export const SIZE_SCALE: Record<SizeId, number> = {
  mini: 0.78,
  regular: 1.0,
  chonk: 1.24,
};

export const SOFTNESS_LIST: readonly SoftnessId[] = [
  'squishy',
  'super',
  'ultra',
] as const;

export const NAME_PREFIXES = [
  'Mochi',
  'Puff',
  'Boba',
  'Lulu',
  'Pip',
  'Nori',
  'Coco',
  'Taro',
  'Mimi',
  'Sunny',
  'Berry',
  'Peaches',
  'Fudge',
  'Waffle',
  'Marshmallow',
  'Bubbles',
  'Pudding',
  'Bean',
  'Cloud',
  'Doodle',
] as const;

export const NAME_SUFFIXES = [
  'bun',
  'pop',
  'puff',
  'drop',
  'bean',
  'roll',
  'cake',
  'bite',
  'ball',
  'boo',
  'kin',
  'ling',
  'moo',
  'pie',
  'toy',
  'y',
] as const;

export const ZONE_DEFS: readonly ZoneDef[] = [
  {
    id: 'workshop',
    label: 'Workshop',
    action: 'workshop',
    x: -12,
    z: -8,
    radius: 3.8,
  },
  {
    id: 'breeding',
    label: 'Breeding Pen',
    action: 'breeding',
    x: 12,
    z: -8,
    radius: 4.3,
  },
  {
    id: 'market',
    label: 'Gift Stall',
    action: 'market',
    x: 0,
    z: 14,
    radius: 3.8,
  },
  {
    id: 'pasture',
    label: 'Pasture',
    action: 'collect',
    x: 0,
    z: -9.2,
    radius: 3.6,
  },
] as const;

export const QUEST_STEPS: readonly QuestStepDef[] = [
  {
    id: 'craft',
    emoji: '🧁',
    title: 'Craft your first friend',
    hint: 'Visit the Workshop (left) — it is free!',
    rewardCoins: 10,
    rewardMaterials: 3,
  },
  {
    id: 'pet',
    emoji: '💕',
    title: 'Pet your squishy',
    hint: 'Tap your new friend or press P!',
    rewardCoins: 8,
    rewardMaterials: 2,
  },
  {
    id: 'gather',
    emoji: '🌿',
    title: 'Gather pasture fluff',
    hint: 'Tap the glowing green Pasture ring!',
    rewardCoins: 10,
    rewardMaterials: 2,
  },
  {
    id: 'craftAgain',
    emoji: '✨',
    title: 'Make a second friend',
    hint: 'Craft another squishy at the Workshop!',
    rewardCoins: 15,
    rewardMaterials: 4,
  },
  {
    id: 'breed',
    emoji: '🐣',
    title: 'Hatch a baby squishy',
    hint: 'Pick 2 happy friends at the Breeding Pen!',
    rewardCoins: 25,
    rewardMaterials: 6,
  },
] as const;

/** Index = current level (0 unused for workshop/pen/pasture; capacity uses step from base 8). */
export const UPGRADE_COSTS: Record<
  'workshop' | 'pen' | 'pasture' | 'capacity',
  readonly number[]
> = {
  workshop: [0, 0, 55, 110],
  pen: [0, 0, 50, 100],
  pasture: [0, 0, 40, 85],
  capacity: [0, 45, 85, 130, 185],
};

export const BASE_SQUISHY_CAPACITY = 8;

export function craftCost(workshopLevel: number): { coins: number; materials: number } {
  return {
    coins: Math.max(8, 16 - (workshopLevel - 1) * 2),
    materials: Math.max(2, 4 - Math.floor((workshopLevel - 1) / 2)),
  };
}

export function breedCost(penLevel: number): number {
  return Math.max(8, 18 - (penLevel - 1) * 4);
}

export type RarityTier = 'Common' | 'Uncommon' | 'Rare' | 'Legendary';

export function rarityScore(t: SquishyTraits): number {
  let score = 0;
  if (t.color === 'rainbow') score += 3;
  if (t.pattern === 'sparkle') score += 2;
  else if (t.pattern === 'hearts' || t.pattern === 'swirls') score += 1;
  if (t.softness === 'ultra') score += 2;
  else if (t.softness === 'super') score += 1;
  if (t.species === 'star') score += 1;
  return score;
}

export function rarityLabel(t: SquishyTraits): RarityTier {
  const s = rarityScore(t);
  if (s >= 5) return 'Legendary';
  if (s >= 3) return 'Rare';
  if (s >= 2) return 'Uncommon';
  return 'Common';
}

export function rarityStars(t: SquishyTraits): string {
  const tier = rarityLabel(t);
  if (tier === 'Legendary') return '★★★';
  if (tier === 'Rare') return '★★';
  if (tier === 'Uncommon') return '★';
  return '';
}

export function sellValue(t: SquishyTraits, generation = 1): number {
  const score = rarityScore(t);
  const base = 12 + score * 7 + Math.min(generation - 1, 5) * 4;
  return Math.round(base);
}

export function collectionKey(t: SquishyTraits): string {
  return `${t.species}|${t.color}|${t.pattern}`;
}

export const ALBUM_MILESTONES: readonly { count: number; coins: number; materials: number; label: string }[] = [
  { count: 5, coins: 20, materials: 4, label: 'Junior Collector' },
  { count: 12, coins: 35, materials: 8, label: 'Squishy Scout' },
  { count: 25, coins: 60, materials: 12, label: 'Plush Explorer' },
  { count: 50, coins: 120, materials: 20, label: 'Bao Master' },
];

export const WEATHER_LIST: readonly WeatherId[] = ['sunny', 'petals', 'rainbow', 'starfall'] as const;

export const WEATHER_META: Record<WeatherId, { emoji: string; label: string }> = {
  sunny: { emoji: '☀️', label: 'Sunny Breeze' },
  petals: { emoji: '🌸', label: 'Blossom Breeze' },
  rainbow: { emoji: '🌈', label: 'Rainbow Drizzle' },
  starfall: { emoji: '🌠', label: 'Starry Skies' },
};

export interface AccessoryDef {
  id: AccessoryId;
  emoji: string;
  label: string;
  unlockStamps: number;
}

export const ACCESSORIES: readonly AccessoryDef[] = [
  { id: 'none', emoji: '✨', label: 'None', unlockStamps: 0 },
  { id: 'sprout', emoji: '🌱', label: 'Sprout', unlockStamps: 0 },
  { id: 'bow', emoji: '🎀', label: 'Ribbon Bow', unlockStamps: 3 },
  { id: 'glasses', emoji: '🕶️', label: 'Star Shades', unlockStamps: 5 },
  { id: 'flower', emoji: '🌸', label: 'Flower Crown', unlockStamps: 10 },
  { id: 'scarf', emoji: '🧣', label: 'Cozy Scarf', unlockStamps: 18 },
  { id: 'wizard', emoji: '🧙', label: 'Magic Hat', unlockStamps: 25 },
];

export interface CraftMixinDef {
  id: CraftMixinId;
  emoji: string;
  label: string;
  hint: string;
  extraMaterials: number;
}

export const CRAFT_MIXINS: readonly CraftMixinDef[] = [
  { id: 'none', emoji: '🎲', label: 'Pure Surprise', hint: 'Classic farm mix', extraMaterials: 0 },
  { id: 'berry', emoji: '🍓', label: 'Berry Jam', hint: 'More Pink/Peach & Hearts', extraMaterials: 1 },
  { id: 'rainbow', emoji: '🌈', label: 'Rainbow Sugar', hint: 'Higher Rainbow & Pastel odds', extraMaterials: 2 },
  { id: 'star', emoji: '⭐', label: 'Star Sprinkles', hint: 'More Star & Sparkle friends', extraMaterials: 2 },
  { id: 'cloud', emoji: '☁️', label: 'Cloud Fluff', hint: 'More Chonk & Ultra-soft', extraMaterials: 1 },
];

export const DEFAULT_FARMER_STYLE: FarmerStyle = {
  hairColor: '#c4783a',
  overallColor: '#5cb86a',
  blouseColor: '#ffb6d0',
  hatColor: '#f0d890',
  bowColor: '#ff6eb4',
};

export const FARMER_PALETTES = {
  hair: [
    { label: 'Chestnut', hex: '#c4783a' },
    { label: 'Honey', hex: '#e6b85c' },
    { label: 'Cocoa', hex: '#5c3828' },
    { label: 'Berry', hex: '#d85c94' },
    { label: 'Lavender', hex: '#9c7ce8' },
    { label: 'Midnight', hex: '#2e2a42' },
  ],
  overall: [
    { label: 'Clover', hex: '#5cb86a' },
    { label: 'Denim', hex: '#5c8ed8' },
    { label: 'Peach', hex: '#f2946e' },
    { label: 'Lilac', hex: '#a884e8' },
    { label: 'Berry', hex: '#e26a9c' },
    { label: 'Butter', hex: '#ecc65c' },
  ],
  blouse: [
    { label: 'Blossom', hex: '#ffb6d0' },
    { label: 'Cream', hex: '#fff4e6' },
    { label: 'Sky', hex: '#a2dcff' },
    { label: 'Mint', hex: '#9cf0d0' },
    { label: 'Lemon', hex: '#fff08c' },
    { label: 'Lavender', hex: '#dcc4ff' },
  ],
  hat: [
    { label: 'Straw', hex: '#f0d890' },
    { label: 'Cream', hex: '#fff2e2' },
    { label: 'Blush', hex: '#ffc4dc' },
    { label: 'Mint', hex: '#b6f0d8' },
    { label: 'Sky', hex: '#b8e0ff' },
  ],
  bow: [
    { label: 'Pink', hex: '#ff6eb4' },
    { label: 'Gold', hex: '#ffd24a' },
    { label: 'Coral', hex: '#ff7e66' },
    { label: 'Aqua', hex: '#4ecce0' },
    { label: 'Violet', hex: '#a06cff' },
  ],
} as const;

export const SPECIES_MASTERY_TIERS = [
  { count: 3, emoji: '🥉', label: 'Bronze' },
  { count: 8, emoji: '🥈', label: 'Silver' },
  { count: 16, emoji: '🥇', label: 'Gold' },
] as const;
