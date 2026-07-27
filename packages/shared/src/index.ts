export const GRID_SIZE = 5;
export const MAX_HP = 100;
export const ORACLE_COST = 8;
export const RIDDLE_COST = 5;
export const FATE_COST = 4;
export const CHAT_COST = 2;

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
  | 'OMEN';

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
  type: Exclude<RoomType, 'START' | 'EXIT'> | 'FORK' | 'RIDDLE' | 'BARGAIN';
  title: string;
  emoji: string;
  description: string;
  dmWhisper: string;
  hpChange: number;
  goldChange: number;
  keyChange: number;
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
  busy: boolean;
  pendingEvent: RoomEvent | null;
  oracleUsedThisFloor: boolean;
  roomsExplored: number;
  buffs: GameBuffs;
  omen: { text: string; trigger: string; reward: number; done: boolean } | null;
  chronicle: string[];
  lastSource: string;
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
}

export interface DmRequest {
  kind: DmKind;
  question?: string;
  payload?: Record<string, unknown>;
}

export interface GameActionResponse {
  state: PublicGameState;
  message?: string;
}
