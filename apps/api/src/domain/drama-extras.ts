import { SessionState, appendChronicle } from './session';

export function shouldCommentStreak(count: number): boolean {
  return count === 3 || count === 5 || count === 7;
}

export function localAlert(): Record<string, unknown> {
  return { line: 'Tes PV s’effritent. Magnifique. Encore un pas…' };
}

export function localDoorTaunt(session: SessionState): Record<string, unknown> {
  return {
    line: `La clé brûle. La porte de « ${session.floorTheme || 'l’étage'} » attend — et moi aussi.`,
  };
}

export function normalizeLine(
  raw: Record<string, unknown>,
  fallback: string,
  max = 220,
): string {
  return String(raw.line || fallback).slice(0, max);
}

export function applyAlertLine(session: SessionState, line: string): void {
  session.dramaAlertUsed = true;
  session.lastWhisper = line;
  appendChronicle(session, `🩸 ${line}`);
}

export function applyDoorTauntLine(session: SessionState, line: string): void {
  session.doorTauntDone = true;
  session.lastWhisper = line;
  appendChronicle(session, `🚪 ${line}`);
}

export function applyStreakLine(session: SessionState, count: number, line: string): void {
  appendChronicle(session, `🔥 Série ×${count} — ${line}`);
}
