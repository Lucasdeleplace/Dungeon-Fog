import { ChallengeGoal, ChallengeState } from '@dungeon-fog/shared';
import { SessionState, appendChronicle, clamp, moodFromScore } from './session';

const GOALS: ChallengeGoal[] = ['explore_3', 'fight_1', 'no_flee'];

const LOCAL_POOL: Omit<ChallengeState, 'progress' | 'done' | 'failed'>[] = [
  {
    title: 'Marche forcée',
    brief: 'Explore 3 cases encore voilées.',
    goal: 'explore_3',
    rewardGold: 16,
    taunt: 'Bouge, statue.',
  },
  {
    title: 'Sang pour sang',
    brief: 'Gagne un combat (ne fuis pas).',
    goal: 'fight_1',
    rewardGold: 18,
    taunt: 'Montre les dents.',
  },
  {
    title: 'Orgueil',
    brief: 'Traverse 2 rencontres sans fuir.',
    goal: 'no_flee',
    rewardGold: 20,
    taunt: 'La fuite t’interdit.',
  },
];

export function localChallenge(): ChallengeState {
  const base = LOCAL_POOL[Math.floor(Math.random() * LOCAL_POOL.length)];
  return { ...base, progress: 0, done: false, failed: false };
}

export function normalizeChallenge(raw: Record<string, unknown>): ChallengeState {
  const goal = GOALS.includes(raw.goal as ChallengeGoal)
    ? (raw.goal as ChallengeGoal)
    : 'explore_3';
  const reward = Number(raw.reward_gold ?? raw.rewardGold) || 15;
  return {
    title: String(raw.title || 'Défi du Maître').slice(0, 56),
    brief: String(raw.brief || 'Survivez avec style.').slice(0, 200),
    goal,
    rewardGold: clamp(reward, 8, 40),
    taunt: String(raw.taunt || 'Amuse-moi.').slice(0, 160),
    progress: 0,
    done: false,
    failed: false,
  };
}

export function isChallengeActive(c: ChallengeState | null | undefined): boolean {
  return Boolean(c && !c.done && !c.failed);
}

export function challengeProgressLabel(c: ChallengeState): string {
  if (c.goal === 'explore_3') return `${Math.min(c.progress, 3)}/3 cases`;
  if (c.goal === 'fight_1') return c.progress >= 1 ? '1/1 combat' : '0/1 combat';
  return `Sans fuir (${c.progress} action${c.progress > 1 ? 's' : ''})`;
}

export function onExploreProgress(session: SessionState): void {
  const c = session.challenge;
  if (!isChallengeActive(c) || !c) return;
  if (c.goal !== 'explore_3') return;
  c.progress += 1;
  if (c.progress >= 3) completeChallenge(session);
}

export function onFightResolved(session: SessionState): void {
  const c = session.challenge;
  if (!isChallengeActive(c) || !c) return;
  if (c.goal === 'fight_1') {
    c.progress = 1;
    completeChallenge(session);
  } else if (c.goal === 'no_flee') {
    c.progress += 1;
    if (c.progress >= 2) completeChallenge(session);
  }
}

export function onFleeResolved(session: SessionState): void {
  const c = session.challenge;
  if (!isChallengeActive(c) || !c) return;
  if (c.goal === 'no_flee') {
    c.failed = true;
    appendChronicle(session, '💀 Défi raté : tu as fui.');
  }
}

export function completeChallenge(session: SessionState): void {
  const c = session.challenge;
  if (!c || c.done) return;
  c.done = true;
  session.gold += c.rewardGold;
  appendChronicle(session, `🏆 Défi réussi ! +${c.rewardGold}◇`);
  session.memory.lastDeed = `Défi « ${c.title} » réussi`;
  session.dmMoodScore = clamp(session.dmMoodScore + 1, -2, 2);
  session.dmMood = moodFromScore(session.dmMoodScore);
}
