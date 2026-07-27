import {
  FINAL_BOSS_FLOOR,
  MINIBOSS_FLOOR,
  RoomEvent,
} from '@dungeon-fog/shared';
import {
  SessionState,
  BossFightState,
  appendChronicle,
  clamp,
} from './session';

export function createBossFight(floor: number): BossFightState {
  if (floor === MINIBOSS_FLOOR) {
    return {
      kind: 'MINIBOSS',
      title: 'Le Premier Reflet',
      emoji: '🪞',
      phase: 1,
      maxPhases: 2,
      hp: 80,
      maxHp: 80,
      canFlee: true,
      defeated: false,
    };
  }
  if (floor === FINAL_BOSS_FLOOR) {
    return {
      kind: 'BOSS',
      title: 'Le Maître du Donjon',
      emoji: '🎭',
      phase: 1,
      maxPhases: 3,
      hp: 120,
      maxHp: 120,
      canFlee: false,
      defeated: false,
    };
  }
  throw new Error(`Pas de boss à l’étage ${floor}`);
}

export function bossPendingEvent(boss: BossFightState): RoomEvent {
  return {
    type: boss.kind,
    title: boss.title,
    emoji: boss.emoji,
    description:
      boss.kind === 'MINIBOSS'
        ? `Un reflet du Maître bloque la porte. Phase ${boss.phase}/${boss.maxPhases}.`
        : `Le Maître se dresse dans l’antre. Phase ${boss.phase}/${boss.maxPhases}. Pas de fuite.`,
    dmWhisper:
      boss.kind === 'MINIBOSS'
        ? 'Brise mon masque… si tu oses.'
        : 'Tu es descendu pour moi. Parfait.',
    hpChange: 0,
    goldChange: 0,
    keyChange: 0,
  };
}

/** Dégâts infligés au boss par un coup du joueur. */
export function playerStrikeDamage(session: SessionState, boss: BossFightState): number {
  const base = 18 + session.armor * 2 + Math.floor(session.floor);
  const phaseBonus = boss.phase * 2;
  return base + phaseBonus + Math.floor(Math.random() * 8);
}

/** Dégâts reçus par le joueur. */
export function bossStrikeDamage(session: SessionState, boss: BossFightState): number {
  const base = boss.kind === 'BOSS' ? 14 : 10;
  let dmg = base + boss.phase * 4 + Math.floor(session.floor / 2);
  if (session.buffs.nextFightHalf) {
    dmg = Math.round(dmg * 0.5);
    session.buffs.nextFightHalf = false;
  }
  if (session.armor > 0) {
    dmg = Math.max(1, dmg - session.armor * 2);
  }
  return dmg;
}

export function applyBossFight(
  session: SessionState,
  choice: 'fight' | 'flee',
): { message: string; phaseChanged: boolean; justDefeated: boolean } {
  const boss = session.boss;
  if (!boss || boss.defeated) {
    return { message: 'Plus de confrontation.', phaseChanged: false, justDefeated: false };
  }

  if (choice === 'flee') {
    if (!boss.canFlee) {
      return {
        message: 'Impossible de fuir. Le Maître referme l’espace.',
        phaseChanged: false,
        justDefeated: false,
      };
    }
    const shame = 8 + boss.phase * 4;
    session.hp = clamp(session.hp - shame, 0, session.maxHp);
    session.boss = null;
    session.pendingEvent = null;
    appendChronicle(session, `🪞 Fuite honteuse devant le Reflet (−${shame} PV).`);
    if (session.hp <= 0) session.gameOver = true;
    return {
      message: `Tu fuis. Le Reflet ricane. −${shame} PV.`,
      phaseChanged: false,
      justDefeated: false,
    };
  }

  const dealt = playerStrikeDamage(session, boss);
  boss.hp = Math.max(0, boss.hp - dealt);
  let message = `Tu frappes (−${dealt} PV boss).`;
  let phaseChanged = false;
  let justDefeated = false;

  if (boss.hp <= 0) {
    if (boss.phase < boss.maxPhases) {
      boss.phase += 1;
      const heal = Math.round(boss.maxHp * (boss.kind === 'BOSS' ? 0.45 : 0.4));
      boss.hp = heal;
      phaseChanged = true;
      message += ` Phase ${boss.phase} ! « ${phaseTaunt(boss)} »`;
      appendChronicle(
        session,
        `${boss.emoji} Phase ${boss.phase}/${boss.maxPhases} — ${boss.title}`,
      );
    } else {
      boss.defeated = true;
      justDefeated = true;
      const gold = boss.kind === 'BOSS' ? 40 : 25;
      session.gold += gold;
      session.hp = clamp(session.hp + 15, 0, session.maxHp);
      message =
        boss.kind === 'BOSS'
          ? `Le Maître s’effondre. +${gold}◇, +15 PV.`
          : `Le Reflet se brise. +${gold}◇, +15 PV.`;
      appendChronicle(session, `🏆 ${message}`);
      session.pendingEvent = null;
      if (boss.kind === 'MINIBOSS') {
        session.minibossDefeated = true;
      }
      session.boss = null;
      return { message, phaseChanged, justDefeated };
    }
  }

  const taken = bossStrikeDamage(session, boss);
  session.hp = clamp(session.hp - taken, 0, session.maxHp);
  message += ` Il riposte (−${taken} PV).`;
  appendChronicle(session, `${boss.emoji} ${message}`);
  if (session.hp <= 0) {
    session.gameOver = true;
    session.pendingEvent = null;
  } else {
    session.pendingEvent = bossPendingEvent(boss);
  }

  return { message, phaseChanged, justDefeated };
}

function phaseTaunt(boss: BossFightState): string {
  if (boss.kind === 'MINIBOSS') {
    return boss.phase === 2 ? 'Le verre se fissure — et rit encore.' : '…';
  }
  if (boss.phase === 2) return 'Le masque tombe. Le vrai visage sourit.';
  if (boss.phase === 3) return 'Je suis le donjon. Tu n’échapperas pas.';
  return 'Encore.';
}
