export const GRID_SIZE = 5;
export const MAX_HP = 100;
export const ORACLE_COST = 8;
export const RIDDLE_COST = 5;
export const FATE_COST = 4;
export const CHAT_COST = 2;
export const WHISPER_MIN_MS = 25_000;
export const WHISPER_MAX_MS = 40_000;

/** Campagne « Trahison du Maître » */
export const CAMPAIGN_FLOORS = 8;
export const MINIBOSS_FLOOR = 4;
export const FINAL_BOSS_FLOOR = 8;

export type CampaignArc = 'guide' | 'fissure' | 'hostile' | 'antre';

export type BossKind = 'MINIBOSS' | 'BOSS';

export interface BossPublicState {
  kind: BossKind;
  title: string;
  emoji: string;
  phase: number;
  maxPhases: number;
  hp: number;
  maxHp: number;
  canFlee: boolean;
}

export const ROOM_TYPES = [
  'MONSTER',
  'TREASURE',
  'TRAP',
  'HEAL',
  'KEY',
  'EMPTY',
] as const;

export type RoomType = (typeof ROOM_TYPES)[number] | 'START' | 'EXIT';

export type DmMood = 'cruel' | 'annoyed' | 'neutral' | 'fascinated';

export type ResolveChoice = 'fight' | 'flee' | 'open' | 'accept';

export type DmKind =
  | 'FLOOR'
  | 'ROOM'
  | 'NARRATION'
  | 'HINT'
  | 'EPITAPH'
  | 'CHAT'
  | 'CHALLENGE'
  | 'FORK'
  | 'RIDDLE'
  | 'VERDICT'
  | 'WHISPER'
  | 'FATE'
  | 'BARGAIN'
  | 'DOOR_TAUNT'
  | 'MOOD'
  | 'ALERT'
  | 'OMEN'
  | 'BOSS'
  | 'BOSS_PHASE'
  | 'ENDING'
  | 'STORY_BEAT';

export interface CellState {
  x: number;
  y: number;
  revealed: boolean;
  type: RoomType | null;
  emoji: string | null;
  title: string | null;
  description: string | null;
  dmWhisper: string;
  eventApplied: boolean;
}

export interface RoomEvent {
  type:
    | Exclude<RoomType, 'START' | 'EXIT'>
    | 'FORK'
    | 'RIDDLE'
    | 'BARGAIN'
    | 'MINIBOSS'
    | 'BOSS';
  title: string;
  emoji: string;
  description: string;
  dmWhisper: string;
  hpChange: number;
  goldChange: number;
  keyChange: number;
  /** Présent si type === 'RIDDLE' — jamais la bonne réponse. */
  riddleChoices?: string[];
  /** Présent si type === 'FORK' — libellés seuls. */
  forkChoices?: string[];
  /** Présent si type === 'BARGAIN'. */
  bargainCost?: number;
  bargainHeal?: number;
}

export interface GameBuffs {
  nextFleeFree: boolean;
  nextFightHalf: boolean;
  nextTreasureDouble: boolean;
  nextTrapAmp: boolean;
  nextRoomBias: 'TREASURE' | 'HEAL' | null;
  rerollNextRoom: boolean;
}

export interface GameMemory {
  themes: string[];
  titles: string[];
  lastDeed: string;
}

export interface PublicGameState {
  id: string;
  floor: number;
  hp: number;
  maxHp: number;
  gold: number;
  keys: number;
  armor: number;
  playerX: number;
  playerY: number;
  cells: CellState[];
  floorTheme: string;
  floorEmoji: string;
  floorMood: string;
  floorThreat: string;
  dmMood: DmMood;
  dmMoodScore: number;
  legendTitle: string;
  gameOver: boolean;
  victory: boolean;
  endingText: string | null;
  campaignFloors: number;
  storyTitle: string;
  storyBeat: string;
  campaignArc: CampaignArc;
  boss: BossPublicState | null;
  minibossDefeated: boolean;
  busy: boolean;
  pendingEvent: RoomEvent | null;
  oracleUsedThisFloor: boolean;
  roomsExplored: number;
  buffs: GameBuffs;
  omen: { text: string; trigger: string; reward: number; done: boolean } | null;
  challenge: ChallengeState | null;
  riddleUsedThisFloor: boolean;
  chronicle: string[];
  lastSource: string;
  lastWhisper: string | null;
}

export type ChallengeGoal = 'explore_3' | 'fight_1' | 'no_flee';

export interface ChallengeState {
  title: string;
  brief: string;
  goal: ChallengeGoal;
  rewardGold: number;
  taunt: string;
  progress: number;
  done: boolean;
  failed: boolean;
}

export interface CreateSessionRequest {
  /** Ignored server-side for security — use server GEMINI_API_KEY */
  preferOnlineDm?: boolean;
}

export interface CreateSessionResponse {
  state: PublicGameState;
}

export interface ExploreRequest {
  x: number;
  y: number;
}

export interface ResolveRequest {
  choice: ResolveChoice;
  /** Index 0..2 pour résoudre une énigme. */
  riddleChoice?: number;
  /** Index 0|1 pour un carrefour. */
  forkChoice?: number;
  /** Accepter ou refuser un pacte. */
  bargainChoice?: 'accept' | 'refuse';
}

export interface DmRequest {
  kind: DmKind;
  question?: string;
  payload?: Record<string, unknown>;
}

export type ShopItemId =
  | 'lantern'
  | 'sonar'
  | 'reroll'
  | 'pact'
  | 'audience'
  | 'wish'
  | 'smoke'
  | 'temper';

export type ShopWishBias = 'TREASURE' | 'HEAL';

export interface ShopItem {
  id: ShopItemId;
  cat: string;
  emoji: string;
  name: string;
  cost: number;
  desc: string;
}

/** Catalogue boutique — effets d’exploration / risque / narration / combat. */
export const SHOP_CATALOG: readonly ShopItem[] = [
  {
    id: 'lantern',
    cat: 'Exploration',
    emoji: '🏮',
    name: 'Lanterne',
    cost: 10,
    desc: 'Révèle les cases adjacentes encore dans le brouillard (sans y marcher).',
  },
  {
    id: 'sonar',
    cat: 'Exploration',
    emoji: '📡',
    name: 'Sonar de clé',
    cost: 12,
    desc: 'Dit si la clé est apparue et dans quelle direction.',
  },
  {
    id: 'reroll',
    cat: 'Risque',
    emoji: '🎲',
    name: 'Charme de relance',
    cost: 15,
    desc: 'Relance l’événement en cours, sinon le prochain à explorer.',
  },
  {
    id: 'pact',
    cat: 'Risque',
    emoji: '📜',
    name: 'Pacte doré',
    cost: 10,
    desc: 'Prochain trésor : or ×2. Prochain piège : bien plus dur.',
  },
  {
    id: 'audience',
    cat: 'Narration',
    emoji: '🗣️',
    name: 'Audience',
    cost: 6,
    desc: 'Le Maître vous confie un secret sur cet étage (IA).',
  },
  {
    id: 'wish',
    cat: 'Narration',
    emoji: '✨',
    name: 'Injonction',
    cost: 14,
    desc: 'Impose la prochaine pièce : Trésor ou Soin.',
  },
  {
    id: 'smoke',
    cat: 'Combat',
    emoji: '💨',
    name: 'Poudre de fuite',
    cost: 12,
    desc: 'Prochaine fuite sans dégâts.',
  },
  {
    id: 'temper',
    cat: 'Combat',
    emoji: '🗡️',
    name: 'Lame trempée',
    cost: 15,
    desc: 'Prochain combat : dégâts subis ÷ 2.',
  },
] as const;

export interface ShopPurchaseRequest {
  itemId: ShopItemId;
  /** Requis pour l’item `wish`. */
  wishBias?: ShopWishBias;
}

export interface GameActionResponse {
  state: PublicGameState;
  message?: string;
}
