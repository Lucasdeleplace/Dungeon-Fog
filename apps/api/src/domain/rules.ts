import { RoomEvent } from '@dungeon-fog/shared';
import { SessionState, appendChronicle, clamp, moodFromScore } from './session';
import { needsKey, fogLeftExcluding, makeKeyEvent } from './key-guarantee';

const FALLBACK: Record<string, Omit<RoomEvent, 'type'>[]> = {
  MONSTER: [
    {
      title: 'Gobelin Voleur',
      emoji: '👺',
      description: 'Un petit gobelin vous saute dessus !',
      dmWhisper: 'Je parie sur le monstre.',
      hpChange: -12,
      goldChange: 5,
      keyChange: 0,
    },
    {
      title: 'Ogre Affamé',
      emoji: '👹',
      description: 'Un ogre rugit et charge !',
      dmWhisper: 'Saigne un peu…',
      hpChange: -25,
      goldChange: 15,
      keyChange: 0,
    },
  ],
  TREASURE: [
    {
      title: 'Coffre Rouillé',
      emoji: '📦',
      description: 'Quelques pièces brillent dans la poussière.',
      dmWhisper: 'L’or attire les idiots.',
      hpChange: 0,
      goldChange: 20,
      keyChange: 0,
    },
  ],
  TRAP: [
    {
      title: 'Dalles Piégées',
      emoji: '⚠️',
      description: 'Des pointes jaillissent du sol !',
      dmWhisper: 'Surprise.',
      hpChange: -15,
      goldChange: 0,
      keyChange: 0,
    },
  ],
  HEAL: [
    {
      title: 'Fontaine Sacrée',
      emoji: '⛲',
      description: 'L’eau claire apaise vos blessures.',
      dmWhisper: 'Un répit… trop court.',
      hpChange: 25,
      goldChange: 0,
      keyChange: 0,
    },
  ],
  KEY: [
    {
      title: 'Clé Ancienne',
      emoji: '🗝️',
      description: 'Une clé gravée repose sur un socle.',
      dmWhisper: 'La serrure t’attend déjà.',
      hpChange: 0,
      goldChange: 0,
      keyChange: 1,
    },
  ],
  EMPTY: [
    {
      title: 'Couloir Vide',
      emoji: '🌫️',
      description: 'Rien ici… seulement le silence.',
      dmWhisper: 'Le silence aussi tue.',
      hpChange: 0,
      goldChange: 0,
      keyChange: 0,
    },
  ],
};

function pickType(session: SessionState, x: number, y: number): string {
  if (needsKey(session) && fogLeftExcluding(session, x, y) <= 1) {
    session.buffs.nextRoomBias = null;
    return 'KEY';
  }

  const bias = session.buffs.nextRoomBias;
  if (
    (bias === 'TREASURE' || bias === 'HEAL') &&
    fogLeftExcluding(session, x, y) > 1
  ) {
    session.buffs.nextRoomBias = null;
    return bias;
  }
  if (bias === 'TREASURE' || bias === 'HEAL') {
    if (!(needsKey(session) && fogLeftExcluding(session, x, y) === 1)) {
      session.buffs.nextRoomBias = null;
    }
  }

  const weights: Record<string, number> = {
    MONSTER: 28 + session.floor * 4,
    TREASURE: 18,
    TRAP: 16 + session.floor * 2,
    HEAL: session.hp < 40 ? 22 : 12,
    KEY: needsKey(session) ? 24 : 2,
    EMPTY: 14,
  };
  if (needsKey(session) && fogLeftExcluding(session, x, y) <= 3) {
    weights.KEY += 40;
  }
  if (session.dmMood === 'cruel') {
    weights.MONSTER += 14;
    weights.TRAP += 10;
  } else if (session.dmMood === 'fascinated') {
    weights.TREASURE += 12;
    weights.HEAL += 10;
  }

  const entries = Object.entries(weights);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [type, w] of entries) {
    r -= w;
    if (r <= 0) return type;
  }
  return 'EMPTY';
}

export function generateLocalRoom(session: SessionState, x: number, y: number): RoomEvent {
  const type = pickType(session, x, y);
  const pool = FALLBACK[type] || FALLBACK.EMPTY;
  const base = { ...pool[Math.floor(Math.random() * pool.length)] };
  const floorScale = 1 + (session.floor - 1) * 0.15;
  if (base.hpChange < 0) base.hpChange = Math.round(base.hpChange * floorScale);
  if (base.goldChange > 0) base.goldChange = Math.round(base.goldChange * floorScale);

  let event: RoomEvent = { type: type as RoomEvent['type'], ...base };
  if (type === 'KEY') event = makeKeyEvent();
  return event;
}

export function applyRoomChanges(
  session: SessionState,
  event: RoomEvent,
  opts: { fleeMultiplier?: number; isFight?: boolean } = {},
): { hpChange: number; goldChange: number } {
  const fleeMultiplier = opts.fleeMultiplier ?? 1;
  // Compat snake_case (fallbacks Gemini / spectral non normalisés).
  const raw = event as RoomEvent & {
    hp_change?: number;
    gold_change?: number;
    key_change?: number;
  };
  let hpChange = Math.round((raw.hpChange ?? raw.hp_change ?? 0) * fleeMultiplier);
  let goldChange = raw.goldChange ?? raw.gold_change ?? 0;
  let keyChange = raw.keyChange ?? raw.key_change ?? 0;
  if (event.type === 'KEY') keyChange = Math.max(1, keyChange);

  if (event.type === 'TREASURE' && session.buffs.nextTreasureDouble && goldChange > 0) {
    goldChange *= 2;
    session.buffs.nextTreasureDouble = false;
    appendChronicle(session, '📜 Pacte : or du trésor doublé !');
  }
  if (event.type === 'TRAP' && session.buffs.nextTrapAmp && hpChange < 0) {
    hpChange = Math.round(hpChange * 1.75);
    session.buffs.nextTrapAmp = false;
  }
  if (event.type === 'TRAP' && session.dmMood === 'cruel' && hpChange < 0) {
    hpChange = Math.round(hpChange * 1.2);
  }
  if (opts.isFight && hpChange < 0 && session.buffs.nextFightHalf) {
    hpChange = Math.round(hpChange * 0.5);
    session.buffs.nextFightHalf = false;
  }
  if (hpChange < 0 && session.armor > 0) {
    const reduced = Math.min(session.armor * 2, Math.abs(hpChange));
    hpChange += reduced;
    if (hpChange > 0) hpChange = 0;
  }
  if (hpChange < 0 && fleeMultiplier === 1) {
    hpChange -= Math.floor((session.floor - 1) * 3);
  }

  session.hp = clamp(session.hp + hpChange, 0, session.maxHp);
  session.gold = Math.max(0, session.gold + goldChange);
  if (keyChange > 0) {
    session.keys += keyChange;
    session.keySpawned = true;
  }
  if (session.hp <= 0) session.gameOver = true;
  return { hpChange, goldChange };
}

export function adjustMood(
  session: SessionState,
  action: string,
  eventType: string,
): void {
  let delta = 0;
  if (action === 'fight') delta = 1;
  else if (action === 'flee') delta = -1;
  else if (eventType === 'TREASURE' || eventType === 'KEY') delta = 1;
  else if (eventType === 'TRAP') delta = -1;
  session.dmMoodScore = clamp(session.dmMoodScore + delta, -2, 2);
  session.dmMood = moodFromScore(session.dmMoodScore);
}

export function localFloorTheme(floor: number) {
  const themes = [
    {
      theme: 'Cryptes de Brume',
      emoji: '🌫️',
      mood: 'La brume ici se souvient de chaque cri.',
      threat: 'Quelque chose rampe sous les dalles.',
      omen: 'Le premier trésor scellera ta chance.',
      omenTrigger: 'TREASURE',
      omenReward: 14,
    },
    {
      theme: 'Forge des Os',
      emoji: '🦴',
      mood: 'L’air sent le fer brûlé et la poussière d’os.',
      threat: 'Les enclumes cognent toutes seules…',
      omen: 'Vaincre une bête apaisera les murs.',
      omenTrigger: 'MONSTER',
      omenReward: 15,
    },
    {
      theme: 'Jardin de Cendres',
      emoji: '🥀',
      mood: 'Des fleurs noires s’ouvrent à votre passage.',
      threat: 'Le pollen endort les imprudents.',
      omen: 'Survivre à un piège paiera l’audace.',
      omenTrigger: 'TRAP',
      omenReward: 16,
    },
  ];
  const t = themes[(floor - 1) % themes.length];
  return {
    ...t,
    theme: `${t.theme} — Étage ${floor}`,
  };
}
