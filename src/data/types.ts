export type Species =
  | 'blob'
  | 'bunny'
  | 'cat'
  | 'bear'
  | 'star'
  | 'fox'
  | 'owl'
  | 'pig';

export type ColorId =
  | 'pink'
  | 'mint'
  | 'lemon'
  | 'lavender'
  | 'sky'
  | 'peach'
  | 'cream'
  | 'rainbow';

export type PatternId =
  | 'solid'
  | 'spots'
  | 'stripes'
  | 'hearts'
  | 'swirls'
  | 'sparkle';

export type SizeId = 'mini' | 'regular' | 'chonk';

export type SoftnessId = 'squishy' | 'super' | 'ultra';

export type WeatherId = 'sunny' | 'petals' | 'rainbow' | 'starfall';

export type AccessoryId =
  | 'none'
  | 'sprout'
  | 'bow'
  | 'glasses'
  | 'flower'
  | 'scarf'
  | 'wizard';

export type CraftMixinId = 'none' | 'berry' | 'rainbow' | 'star' | 'cloud';

export interface FarmerStyle {
  hairColor: string;
  overallColor: string;
  blouseColor: string;
  hatColor: string;
  bowColor: string;
}

export type GraphicsQuality = 'high' | 'low';

export type TouchControlsMode = 'auto' | 'on' | 'off';

export type QuestStepId = 'craft' | 'pet' | 'gather' | 'craftAgain' | 'breed';

export type ZoneId = 'workshop' | 'breeding' | 'market' | 'pasture';

export type ZoneAction = 'workshop' | 'breeding' | 'market' | 'collect';

export type DailyGoalKind = 'pet' | 'gather' | 'stamp' | 'order';

export interface ZoneDef {
  id: ZoneId;
  label: string;
  action: ZoneAction;
  x: number;
  z: number;
  radius: number;
}

export interface QuestStepDef {
  id: QuestStepId;
  emoji: string;
  title: string;
  hint: string;
  rewardCoins: number;
  rewardMaterials: number;
}

export interface PlayerSettings {
  soundEnabled: boolean;
  musicEnabled?: boolean;
  soundVolume?: number;
  graphicsQuality: GraphicsQuality;
  showTouchControls?: TouchControlsMode;
  showGuide?: boolean;
}

export interface SquishyTraits {
  species: Species;
  color: ColorId;
  pattern: PatternId;
  size: SizeId;
  softness: SoftnessId;
}

export interface Squishy {
  id: string;
  name: string;
  traits: SquishyTraits;
  happiness: number;
  age: number;
  generation: number;
  parentIds: [string | null, string | null];
  createdAt: number;
  x: number;
  z: number;
  favorite?: boolean;
  accessory?: AccessoryId;
}

export interface MarketOrder {
  id: string;
  species?: Species;
  color?: ColorId;
  pattern?: PatternId;
  rewardCoins: number;
  rewardMaterials: number;
  dayCreated: number;
  label: string;
}

export interface QuestProgress {
  craft: boolean;
  pet: boolean;
  gather: boolean;
  craftAgain: boolean;
  breed: boolean;
  dismissed: boolean;
  celebrated: Partial<Record<QuestStepId | 'complete', boolean>>;
}

export interface DailyGoalState {
  day: number;
  pets: number;
  gathers: number;
  stamps: number;
  orders: number;
  claimed: Partial<Record<DailyGoalKind, boolean>>;
}

export interface FarmState {
  coins: number;
  materials: number;
  workshopLevel: number;
  penLevel: number;
  pastureLevel: number;
  maxSquishies: number;
  squishies: Squishy[];
  totalBred: number;
  totalCrafted: number;
  totalSold: number;
  day: number;
  collection: string[];
  quests: QuestProgress;
  marketOrder?: MarketOrder;
  timeOfDay: number;
  lastGatherAt?: number;
  lastOrderSkipDay?: number;
  dailyGoals?: DailyGoalState;
  albumMilestones?: number[];
  weather?: WeatherId;
  carriedSquishyId?: string | null;
}

export interface Account {
  username: string;
  passwordHash: string;
  displayName: string;
  createdAt: number;
  farm: FarmState;
  isGuest?: boolean;
  settings?: PlayerSettings;
  farmerStyle?: FarmerStyle;
  avatarSquishy?: { species: Species; color: ColorId; pattern: PatternId };
}

export interface AccountsDb {
  version: 1;
  accounts: Record<string, Account>;
}

export type WorldObstacle =
  | { kind: 'circle'; x: number; z: number; r: number }
  | { kind: 'box'; x: number; z: number; hw: number; hd: number };
