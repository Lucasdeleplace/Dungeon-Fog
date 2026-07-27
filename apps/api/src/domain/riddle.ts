import { RoomEvent } from '@dungeon-fog/shared';
import {
  PendingRiddleMeta,
  SessionState,
  appendChronicle,
  clamp,
  moodFromScore,
} from './session';

export type RiddleMeta = PendingRiddleMeta;

export function localRiddle(session: SessionState): Record<string, unknown> {
  const theme = session.floorTheme || 'ce donjon';
  return {
    riddle: `Dans « ${theme} », qu’est-ce qui ouvre sans jamais refermer la main ?`,
    choices: ['Une clé', 'Un piège', 'Un écho'],
    correct: 0,
    reward_gold: 10,
    reward_hp: 0,
    success: 'Correct. Trop facile… pour l’instant.',
    fail: 'Faux. L’ombre ricane à ta place.',
  };
}

export function normalizeRiddle(raw: Record<string, unknown>): {
  publicEvent: RoomEvent;
  meta: RiddleMeta;
} {
  let choices = Array.isArray(raw.choices)
    ? raw.choices.map((c) => String(c).slice(0, 56) || '…')
    : [];
  while (choices.length < 3) choices.push(`Choix ${choices.length + 1}`);
  choices = choices.slice(0, 3);

  let correct = Number(raw.correct);
  if (!Number.isInteger(correct) || correct < 0 || correct > 2) correct = 0;

  const meta: RiddleMeta = {
    correct,
    rewardGold: clamp(Number(raw.reward_gold) || 10, 5, 25),
    rewardHp: clamp(Number(raw.reward_hp) || 0, 0, 20),
    success: String(raw.success || 'Juste.').slice(0, 200),
    fail: String(raw.fail || 'Faux.').slice(0, 200),
  };

  const publicEvent: RoomEvent = {
    type: 'RIDDLE',
    title: 'Énigme du Maître',
    emoji: '🧩',
    description: String(raw.riddle || 'Qui ose ?').slice(0, 280),
    dmWhisper: 'Une réponse. Un prix.',
    hpChange: 0,
    goldChange: 0,
    keyChange: 0,
    riddleChoices: choices,
  };

  return { publicEvent, meta };
}

export function applyRiddleAnswer(
  session: SessionState,
  meta: RiddleMeta,
  choiceIdx: number,
): { ok: boolean; message: string } {
  const ok = choiceIdx === meta.correct;
  if (ok) {
    session.gold += meta.rewardGold;
    if (meta.rewardHp) {
      session.hp = clamp(session.hp + meta.rewardHp, 0, session.maxHp);
    }
    session.dmMoodScore = clamp(session.dmMoodScore + 1, -2, 2);
    session.dmMood = moodFromScore(session.dmMoodScore);
    session.memory.lastDeed = 'Énigme résolue';
    appendChronicle(session, `🧩 Bonne réponse — +${meta.rewardGold}◇`);
    return { ok: true, message: meta.success };
  }

  session.hp = clamp(session.hp - 12, 0, session.maxHp);
  session.dmMoodScore = clamp(session.dmMoodScore - 1, -2, 2);
  session.dmMood = moodFromScore(session.dmMoodScore);
  session.memory.lastDeed = 'Énigme ratée';
  appendChronicle(session, '🧩 Mauvaise réponse — -12 PV');
  if (session.hp <= 0) session.gameOver = true;
  return { ok: false, message: meta.fail };
}
