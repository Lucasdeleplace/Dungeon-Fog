import { RoomEvent } from '@dungeon-fog/shared';
import {
  PendingForkMeta,
  SessionState,
  appendChronicle,
  clamp,
} from './session';

export type ForkEffect = 'gold' | 'heal' | 'damage' | 'curse';

export interface ForkOption {
  label: string;
  effect: ForkEffect;
  value: number;
  result: string;
}

const EFFECTS: ForkEffect[] = ['gold', 'heal', 'damage', 'curse'];

function normChoice(
  raw: unknown,
  fallback: ForkOption,
): ForkOption {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const effect = EFFECTS.includes(c.effect as ForkEffect)
    ? (c.effect as ForkEffect)
    : fallback.effect;
  return {
    label: String(c.label || fallback.label).slice(0, 40),
    effect,
    value: Number(c.value) || fallback.value,
    result: String(c.result || fallback.result).slice(0, 180),
  };
}

export function localFork(): Record<string, unknown> {
  return {
    title: 'Carrefour d’ombres',
    prompt: 'Une voix offre deux portes : l’une sent l’or, l’autre le fer chaud.',
    dm_whisper: 'Je connais déjà ton choix.',
    choice_a: {
      label: 'Porte dorée',
      effect: 'gold',
      value: 12,
      result: 'Des pièces tombent… trop facilement.',
    },
    choice_b: {
      label: 'Porte de fer',
      effect: 'damage',
      value: 14,
      result: 'La chaleur te mord la peau.',
    },
  };
}

export function normalizeFork(raw: Record<string, unknown>): {
  publicEvent: RoomEvent;
  meta: PendingForkMeta;
} {
  const a = normChoice(raw.choice_a, {
    label: 'Gauche',
    effect: 'gold',
    value: 8,
    result: 'Un gain.',
  });
  const b = normChoice(raw.choice_b, {
    label: 'Droite',
    effect: 'damage',
    value: 12,
    result: 'Une brûlure.',
  });

  return {
    publicEvent: {
      type: 'FORK',
      title: String(raw.title || 'Carrefour').slice(0, 56),
      emoji: '🛤️',
      description: String(raw.prompt || 'Deux chemins.').slice(0, 240),
      dmWhisper: String(raw.dm_whisper || 'Choisis mal. Je préfère.').slice(0, 180),
      hpChange: 0,
      goldChange: 0,
      keyChange: 0,
      forkChoices: [a.label, b.label],
    },
    meta: { a, b },
  };
}

export function applyForkChoice(
  session: SessionState,
  meta: PendingForkMeta,
  choiceIdx: number,
): string {
  const choice = choiceIdx === 0 ? meta.a : meta.b;
  let msg = choice.result || 'Ainsi soit-il.';

  if (choice.effect === 'gold') {
    const g = Number(choice.value) || 5;
    session.gold = Math.max(0, session.gold + g);
    msg = choice.result || `${g > 0 ? '+' : ''}${g}◇`;
  } else if (choice.effect === 'heal') {
    const h = Number(choice.value) || 10;
    session.hp = clamp(session.hp + h, 0, session.maxHp);
    msg = choice.result || `+${h} PV`;
  } else if (choice.effect === 'damage') {
    const d = -Math.abs(Number(choice.value) || 12);
    session.hp = clamp(session.hp + d, 0, session.maxHp);
    msg = choice.result || `${d} PV`;
    if (session.hp <= 0) session.gameOver = true;
  } else if (choice.effect === 'curse') {
    session.buffs.nextTrapAmp = true;
    msg = choice.result || 'Un piège futur sera pire.';
  }

  session.memory.lastDeed = `Carrefour : ${choice.label}`;
  appendChronicle(session, `🛤️ ${choice.label} → ${msg}`);
  return msg;
}
