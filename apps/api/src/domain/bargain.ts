import { RoomEvent } from '@dungeon-fog/shared';
import {
  PendingBargainMeta,
  SessionState,
  appendChronicle,
  clamp,
  moodFromScore,
} from './session';

export function localBargain(session: SessionState): Record<string, unknown> {
  return {
    title: 'Pacte de miséricorde',
    pitch: 'Donne-moi un peu d’or. Je te rends un peu de sang.',
    cost_gold: Math.min(12, Math.max(6, session.gold)),
    heal_hp: 24,
    refuse_line: 'Refuse. Saigne donc avec dignité.',
    accept_line: 'Marché conclu. Ne me remercie pas.',
    dm_whisper: 'Je suis généreux… quand ça m’arrange.',
  };
}

export function normalizeBargain(
  raw: Record<string, unknown>,
  session: SessionState,
): { publicEvent: RoomEvent; meta: PendingBargainMeta } | null {
  let cost = clamp(Number(raw.cost_gold) || 8, 4, 20);
  cost = Math.min(cost, session.gold);
  if (cost < 4) return null;

  const healHp = clamp(Number(raw.heal_hp) || 22, 12, 40);
  const pitch = String(raw.pitch || 'Or contre sang.').slice(0, 220);
  const meta: PendingBargainMeta = {
    costGold: cost,
    healHp,
    acceptLine: String(raw.accept_line || 'Marché conclu.').slice(0, 180),
    refuseLine: String(raw.refuse_line || 'Refuse donc.').slice(0, 180),
  };

  return {
    publicEvent: {
      type: 'BARGAIN',
      title: String(raw.title || 'Pacte de miséricorde').slice(0, 56),
      emoji: '🕯️',
      description: `${pitch} (${cost}◇ → +${healHp} PV)`,
      dmWhisper: String(raw.dm_whisper || '').slice(0, 160),
      hpChange: 0,
      goldChange: 0,
      keyChange: 0,
      bargainCost: cost,
      bargainHeal: healHp,
    },
    meta,
  };
}

export function applyBargainChoice(
  session: SessionState,
  meta: PendingBargainMeta,
  choice: 'accept' | 'refuse',
): string {
  if (choice === 'accept') {
    if (session.gold < meta.costGold) {
      appendChronicle(session, '🕯️ Pacte raté — plus assez d’or.');
      return 'Tu n’as même plus l’or. Pathétique.';
    }
    session.gold -= meta.costGold;
    session.hp = clamp(session.hp + meta.healHp, 0, session.maxHp);
    session.dmMoodScore = clamp(session.dmMoodScore + 1, -2, 2);
    session.dmMood = moodFromScore(session.dmMoodScore);
    session.memory.lastDeed = 'Pacte de miséricorde accepté';
    appendChronicle(
      session,
      `🕯️ Pacte accepté (−${meta.costGold}◇, +${meta.healHp} PV)`,
    );
    return meta.acceptLine;
  }

  session.dmMoodScore = clamp(session.dmMoodScore - 1, -2, 2);
  session.dmMood = moodFromScore(session.dmMoodScore);
  session.memory.lastDeed = 'Pacte refusé';
  appendChronicle(session, '🕯️ Pacte refusé.');
  return meta.refuseLine;
}
