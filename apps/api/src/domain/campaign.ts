import {
  CAMPAIGN_FLOORS,
  CampaignArc,
  FINAL_BOSS_FLOOR,
  MINIBOSS_FLOOR,
} from '@dungeon-fog/shared';

export interface StoryBeat {
  title: string;
  line: string;
  arc: CampaignArc;
}

export function arcForFloor(floor: number): CampaignArc {
  if (floor <= 3) return 'guide';
  if (floor === MINIBOSS_FLOOR) return 'fissure';
  if (floor < FINAL_BOSS_FLOOR) return 'hostile';
  return 'antre';
}

export function beatForFloor(floor: number): StoryBeat {
  if (floor <= 1) {
    return {
      title: 'Le Guide',
      arc: 'guide',
      line: 'Prisonnier. Le Maître te guide — pour mieux te briser. Descends. Survive. Vaincs-le.',
    };
  }
  if (floor === 2) {
    return {
      title: 'Le Guide',
      arc: 'guide',
      line: 'Il applaudit tes pas. Trop tôt. Trop fort. Quelque chose cloche.',
    };
  }
  if (floor === 3) {
    return {
      title: 'Le Guide',
      arc: 'guide',
      line: 'Les murs se souviennent de toi. Le Maître aussi — et il sourit trop.',
    };
  }
  if (floor === MINIBOSS_FLOOR) {
    return {
      title: 'La Fêlure',
      arc: 'fissure',
      line: 'Le masque craque. Un Reflet du Maître barre la porte. Brise-le, ou reste ici.',
    };
  }
  if (floor === 5) {
    return {
      title: 'À découvert',
      arc: 'hostile',
      line: 'Plus de rôle. Il te hait ouvertement. Chaque case est un piège nommé.',
    };
  }
  if (floor === 6) {
    return {
      title: 'À découvert',
      arc: 'hostile',
      line: 'Il ne te soigne plus pour t’aider. Il te soigne pour prolonger le spectacle.',
    };
  }
  if (floor === 7) {
    return {
      title: 'À découvert',
      arc: 'hostile',
      line: 'L’antre n’est plus loin. L’air sent le fer et la vanité.',
    };
  }
  return {
    title: 'L’Antre',
    arc: 'antre',
    line: 'Le Maître t’attend. Pas de fuite. Vaincs-le — ou meurs pour son amusement.',
  };
}

export function introLines(): string[] {
  return [
    '🎭 Tu es un prisonnier du donjon. Le Maître te tend la main… trop volontiers.',
    '📜 But : descendre huit étages, briser son masque, le vaincre, t’échapper.',
    '⚠ Il n’est pas ton allié. Il est la raison pour laquelle tu tombes.',
  ];
}

export function postMinibossRevelation(): string {
  return '🎭 Révélation : le Reflet n’était qu’un masque. Le vrai Maître rit plus bas — et t’attend.';
}

export function isBossFloor(floor: number): boolean {
  return floor === MINIBOSS_FLOOR || floor === FINAL_BOSS_FLOOR;
}

export function isFinalFloor(floor: number): boolean {
  return floor === FINAL_BOSS_FLOOR;
}

export function campaignProgressLabel(floor: number): string {
  return `Étage ${floor} / ${CAMPAIGN_FLOORS}`;
}

/** Contexte court injecté dans les prompts Gemini. */
export function arcPromptContext(floor: number): string {
  const beat = beatForFloor(floor);
  const arc = beat.arc;
  if (arc === 'guide') {
    return `Arc=guide (étages 1-3). Le Maître joue l'allié ironique, sème la trahison. Beat: ${beat.line}`;
  }
  if (arc === 'fissure') {
    return `Arc=fissure (étage 4). Mini-boss: le Masque / Premier Reflet. Beat: ${beat.line}`;
  }
  if (arc === 'hostile') {
    return `Arc=hostile (étages 5-7). Le Maître est ouvertement cruel. Beat: ${beat.line}`;
  }
  return `Arc=antre (étage 8). Confrontation finale avec le Maître. Beat: ${beat.line}`;
}
