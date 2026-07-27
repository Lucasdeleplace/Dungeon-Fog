import { RoomEvent } from '@dungeon-fog/shared';
import { SessionState, cellAt } from './session';

export function needsKey(session: SessionState): boolean {
  if (session.keySpawned || session.keys > 0) return false;
  if (session.cells.some((c) => c.type === 'KEY')) return false;
  return true;
}

export function fogLeftExcluding(session: SessionState, x: number, y: number): number {
  return session.cells.filter((c) => !c.revealed && !(c.x === x && c.y === y)).length;
}

export function makeKeyEvent(): RoomEvent {
  return {
    type: 'KEY',
    title: 'Clé Ancienne',
    emoji: '🗝️',
    description: 'Une clé gravée repose ici — le donjon refuse de vous laisser sans issue.',
    dmWhisper: 'Même moi, j’ai des règles.',
    hpChange: 0,
    goldChange: 0,
    keyChange: 1,
  };
}

export function guaranteeKeyEvent(
  session: SessionState,
  event: RoomEvent,
  x: number,
  y: number,
): RoomEvent {
  if (!needsKey(session)) return event;
  if (event.type === 'KEY') return event;
  const left = fogLeftExcluding(session, x, y);
  if (left <= 1) {
    if (left === 0) session.buffs.nextRoomBias = null;
    return makeKeyEvent();
  }
  return event;
}

/** Si la carte est entièrement révélée sans clé, plante une KEY récupérable. */
export function ensureKeyReachable(session: SessionState): RoomEvent | null {
  if (!needsKey(session)) return null;
  if (session.cells.some((c) => !c.revealed)) return null;

  const keyEvent = makeKeyEvent();
  const cell =
    session.cells.find(
      (c) =>
        c.revealed &&
        c.type !== 'START' &&
        c.type !== 'EXIT' &&
        (c.type === 'EMPTY' || c.emoji === '👁️'),
    ) ||
    cellAt(session, session.playerX, session.playerY) ||
    session.cells.find((c) => c.revealed && c.type !== 'START' && c.type !== 'EXIT');

  if (cell && cell.type !== 'EXIT') {
    cell.type = 'KEY';
    cell.emoji = keyEvent.emoji;
    cell.title = keyEvent.title;
    cell.description = keyEvent.description;
    cell.dmWhisper = keyEvent.dmWhisper;
    cell.revealed = true;
    cell.eventApplied = false;
  }
  return keyEvent;
}
