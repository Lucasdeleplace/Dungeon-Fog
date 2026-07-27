import {
  CellState,
  ChallengeState,
  GameBuffs,
  GameMemory,
  GRID_SIZE,
  MAX_HP,
  PublicGameState,
  RoomEvent,
  DmMood,
} from '@dungeon-fog/shared';

export interface PendingRiddleMeta {
  correct: number;
  rewardGold: number;
  rewardHp: number;
  success: string;
  fail: string;
}

export interface PendingForkOption {
  label: string;
  effect: 'gold' | 'heal' | 'damage' | 'curse';
  value: number;
  result: string;
}

export interface PendingForkMeta {
  a: PendingForkOption;
  b: PendingForkOption;
}

export interface PendingBargainMeta {
  costGold: number;
  healHp: number;
  acceptLine: string;
  refuseLine: string;
}

export interface SessionState {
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
  pendingEvent: RoomEvent | null;
  /** Réponse correcte d’énigme — jamais exposée au client. */
  pendingRiddleMeta: PendingRiddleMeta | null;
  /** Effets du carrefour — jamais exposés au client. */
  pendingForkMeta: PendingForkMeta | null;
  pendingBargainMeta: PendingBargainMeta | null;
  keySpawned: boolean;
  oracleUsedThisFloor: boolean;
  roomsExplored: number;
  exploreStreak: number;
  buffs: GameBuffs;
  memory: GameMemory;
  omen: { text: string; trigger: string; reward: number; done: boolean } | null;
  challenge: ChallengeState | null;
  chronicle: string[];
  lastSource: string;
  lastWhisper: string | null;
  riddleUsedThisFloor: boolean;
  bargainUsedThisFloor: boolean;
  doorTauntDone: boolean;
  dramaAlertUsed: boolean;
}

export function defaultBuffs(): GameBuffs {
  return {
    nextFleeFree: false,
    nextFightHalf: false,
    nextTreasureDouble: false,
    nextTrapAmp: false,
    nextRoomBias: null,
    rerollNextRoom: false,
  };
}

export function createEmptySession(id: string): SessionState {
  return {
    id,
    floor: 1,
    hp: MAX_HP,
    maxHp: MAX_HP,
    gold: 20,
    keys: 0,
    armor: 0,
    playerX: 0,
    playerY: 0,
    cells: [],
    floorTheme: '',
    floorEmoji: '🏰',
    floorMood: '',
    floorThreat: '',
    dmMood: 'neutral',
    dmMoodScore: 0,
    legendTitle: '',
    gameOver: false,
    pendingEvent: null,
    pendingRiddleMeta: null,
    pendingForkMeta: null,
    pendingBargainMeta: null,
    keySpawned: false,
    oracleUsedThisFloor: false,
    roomsExplored: 0,
    exploreStreak: 0,
    buffs: defaultBuffs(),
    memory: { themes: [], titles: [], lastDeed: '' },
    omen: null,
    challenge: null,
    chronicle: [],
    lastSource: '',
    lastWhisper: null,
    riddleUsedThisFloor: false,
    bargainUsedThisFloor: false,
    doorTauntDone: false,
    dramaAlertUsed: false,
  };
}

export function initFloorGrid(session: SessionState): void {
  session.playerX = 0;
  session.playerY = 0;
  session.keys = 0;
  session.keySpawned = false;
  session.pendingEvent = null;
  session.pendingRiddleMeta = null;
  session.pendingForkMeta = null;
  session.pendingBargainMeta = null;
  session.gameOver = false;
  session.oracleUsedThisFloor = false;
  session.riddleUsedThisFloor = false;
  session.bargainUsedThisFloor = false;
  session.doorTauntDone = false;
  session.roomsExplored = 0;
  session.exploreStreak = 0;
  session.omen = null;
  session.challenge = null;
  session.cells = [];

  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const isStart = x === 0 && y === 0;
      const isExit = x === GRID_SIZE - 1 && y === GRID_SIZE - 1;
      session.cells.push({
        x,
        y,
        revealed: isStart || isExit,
        type: isStart ? 'START' : isExit ? 'EXIT' : null,
        emoji: isStart ? '🧙‍♂️' : isExit ? '🚪' : null,
        title: isStart ? 'Vous' : isExit ? 'Porte de Sortie' : null,
        description: isStart
          ? 'Votre point de départ.'
          : isExit
            ? 'Verrouillée. Il vous faut une clé.'
            : null,
        dmWhisper: '',
        eventApplied: isStart || isExit,
      });
    }
  }
}

export function toPublicState(session: SessionState): PublicGameState {
  return {
    id: session.id,
    floor: session.floor,
    hp: session.hp,
    maxHp: session.maxHp,
    gold: session.gold,
    keys: session.keys,
    armor: session.armor,
    playerX: session.playerX,
    playerY: session.playerY,
    cells: session.cells,
    floorTheme: session.floorTheme,
    floorEmoji: session.floorEmoji,
    floorMood: session.floorMood,
    floorThreat: session.floorThreat,
    dmMood: session.dmMood,
    dmMoodScore: session.dmMoodScore,
    legendTitle: session.legendTitle,
    gameOver: session.gameOver,
    busy: false,
    pendingEvent: session.pendingEvent,
    oracleUsedThisFloor: session.oracleUsedThisFloor,
    roomsExplored: session.roomsExplored,
    buffs: { ...session.buffs },
    omen: session.omen,
    challenge: session.challenge ? { ...session.challenge } : null,
    riddleUsedThisFloor: session.riddleUsedThisFloor,
    chronicle: session.chronicle.slice(0, 30),
    lastSource: session.lastSource,
    lastWhisper: session.lastWhisper,
  };
}

export function cellAt(session: SessionState, x: number, y: number): CellState | undefined {
  return session.cells.find((c) => c.x === x && c.y === y);
}

export function isAdjacent(x1: number, y1: number, x2: number, y2: number): boolean {
  return Math.abs(x1 - x2) + Math.abs(y1 - y2) === 1;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function appendChronicle(session: SessionState, line: string): void {
  session.chronicle.unshift(line);
  if (session.chronicle.length > 40) session.chronicle.length = 40;
}

export function moodFromScore(score: number): DmMood {
  const s = clamp(score, -2, 2);
  if (s <= -2) return 'cruel';
  if (s === -1) return 'annoyed';
  if (s >= 1) return 'fascinated';
  return 'neutral';
}
