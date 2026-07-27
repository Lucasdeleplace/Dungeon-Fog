import { SessionState } from './session';

export function localWhisper(session: SessionState): Record<string, unknown> {
  const theme = session.floorTheme || 'la brume';
  const lastTitle = session.memory.titles[session.memory.titles.length - 1];
  const pool = [
    `Dans « ${theme} », quelque chose compte tes pas.`,
    'Je pourrais éteindre ta lanterne. Pas encore.',
    'L’or que tu portes sent déjà la tombe.',
    lastTitle
      ? `Je me souviens de « ${lastTitle} ».`
      : 'Le silence te regarde plus longtemps que moi.',
    'Continue. Les murs s’impatientent.',
  ];
  return { whisper: pool[Math.floor(Math.random() * pool.length)] };
}

export function normalizeWhisper(raw: Record<string, unknown>): string {
  return String(raw.whisper || '…').slice(0, 90);
}
