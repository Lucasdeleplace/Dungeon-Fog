import { SHOP_CATALOG, ShopItem, ShopItemId, ShopWishBias } from '@dungeon-fog/shared';
import { SessionState, appendChronicle, cellAt, isAdjacent } from './session';
import { ensureKeyReachable } from './key-guarantee';

export function findShopItem(itemId: ShopItemId): ShopItem | undefined {
  return SHOP_CATALOG.find((i) => i.id === itemId);
}

export function applyLantern(session: SessionState): {
  ok: boolean;
  fogCount: number;
  rescued: boolean;
  message: string;
} {
  const fog = session.cells.filter(
    (c) =>
      !c.revealed && isAdjacent(session.playerX, session.playerY, c.x, c.y),
  );
  if (!fog.length) {
    return {
      ok: false,
      fogCount: 0,
      rescued: false,
      message: 'Rien à éclairer autour de vous.',
    };
  }
  for (const c of fog) {
    c.revealed = true;
    c.type = 'EMPTY';
    c.emoji = '👁️';
    c.title = 'Zone éclairée';
    c.description = 'Repérée à la lanterne — sans danger apparent.';
    c.dmWhisper = 'Je te laisse tricher… un peu.';
    c.eventApplied = true;
  }
  const rescued = Boolean(ensureKeyReachable(session));
  const message = rescued
    ? `${fog.length} case(s) éclairée(s) — et une clé brillait sous la brume.`
    : `${fog.length} case(s) adjacente(s) révélée(s).`;
  appendChronicle(
    session,
    rescued
      ? `🏮 Lanterne : ${fog.length} case(s). 🗝️ Une clé a été révélée.`
      : `🏮 Lanterne : ${fog.length} case(s) éclairée(s).`,
  );
  return { ok: true, fogCount: fog.length, rescued, message };
}

export function sonarMessage(session: SessionState): string {
  const keyCell = session.cells.find((c) => c.type === 'KEY');
  if (session.keys > 0) {
    return 'Vous avez déjà la clé. La sortie vous attend.';
  }
  if (!session.keySpawned || !keyCell) {
    return 'La clé n’a pas encore été engendrée dans cet étage.';
  }
  const dx = keyCell.x - session.playerX;
  const dy = keyCell.y - session.playerY;
  const dirs: string[] = [];
  // Même convention que le legacy (dy > 0 → nord).
  if (dy > 0) dirs.push('nord');
  if (dy < 0) dirs.push('sud');
  if (dx > 0) dirs.push('est');
  if (dx < 0) dirs.push('ouest');
  return keyCell.revealed
    ? `La clé est déjà visible (${dirs.join('-') || 'ici'}).`
    : `Le sonar pulse vers le ${dirs.join('-') || 'centre'}.`;
}

export function applyWish(session: SessionState, bias: ShopWishBias): string {
  session.buffs.nextRoomBias = bias;
  const label = bias === 'TREASURE' ? 'Trésor' : 'Soin';
  appendChronicle(session, `✨ Injonction : prochaine pièce = ${label}.`);
  return `La prochaine case inconnue sera un ${label.toLowerCase()}… en principe.`;
}

export function applyPact(session: SessionState): string {
  session.buffs.nextTreasureDouble = true;
  session.buffs.nextTrapAmp = true;
  appendChronicle(session, '📜 Pacte doré activé.');
  return 'Prochain trésor juteux. Prochain piège cruel.';
}

export function applySmoke(session: SessionState): string {
  session.buffs.nextFleeFree = true;
  appendChronicle(session, '💨 Poudre de fuite prête.');
  return 'Votre prochaine fuite sera sans dégâts.';
}

export function applyTemper(session: SessionState): string {
  session.buffs.nextFightHalf = true;
  appendChronicle(session, '🗡️ Lame trempée prête.');
  return 'Au prochain combat, les coups adverses sont amortis.';
}

export function applyRerollBuff(session: SessionState): string {
  session.buffs.rerollNextRoom = true;
  appendChronicle(session, '🎲 Charme de relance : prochaine case.');
  return 'La prochaine case explorée sera relancée une fois.';
}

export function syncPendingToCell(session: SessionState): void {
  const event = session.pendingEvent;
  if (!event) return;
  const cell = cellAt(session, session.playerX, session.playerY);
  if (!cell) return;
  cell.type = event.type as typeof cell.type;
  cell.emoji = event.emoji;
  cell.title = event.title;
  cell.description = event.description;
  cell.dmWhisper = event.dmWhisper;
}
