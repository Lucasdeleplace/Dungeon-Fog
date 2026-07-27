import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CAMPAIGN_FLOORS,
  DmKind,
  ExploreRequest,
  FINAL_BOSS_FLOOR,
  MINIBOSS_FLOOR,
  ORACLE_COST,
  PublicGameState,
  ResolveChoice,
  RIDDLE_COST,
  RoomEvent,
  ShopPurchaseRequest,
} from '@dungeon-fog/shared';
import { v4 as uuid } from 'uuid';
import {
  appendChronicle,
  cellAt,
  clamp,
  createEmptySession,
  initFloorGrid,
  isAdjacent,
  syncStoryBeat,
  toPublicState,
} from '../domain/session';
import {
  adjustMood,
  applyRoomChanges,
} from '../domain/rules';
import { ensureKeyReachable } from '../domain/key-guarantee';
import {
  applyLantern,
  applyPact,
  applyRerollBuff,
  applySmoke,
  applyTemper,
  applyWish,
  findShopItem,
  sonarMessage,
  syncPendingToCell,
} from '../domain/shop';
import {
  isChallengeActive,
  normalizeChallenge,
  onExploreProgress,
  onFightResolved,
  onFleeResolved,
} from '../domain/challenge';
import { applyRiddleAnswer, normalizeRiddle } from '../domain/riddle';
import { applyForkChoice, normalizeFork } from '../domain/fork';
import { applyBargainChoice, normalizeBargain } from '../domain/bargain';
import { normalizeWhisper } from '../domain/whisper';
import {
  applyAlertLine,
  applyDoorTauntLine,
  applyStreakLine,
  normalizeLine,
  shouldCommentStreak,
} from '../domain/drama-extras';
import {
  introLines,
  isBossFloor,
  postMinibossRevelation,
} from '../domain/campaign';
import {
  applyBossFight,
  bossPendingEvent,
  createBossFight,
} from '../domain/boss';
import { InMemoryGameStore } from '../infrastructure/persistence/in-memory-game.store';
import { GeminiDmAdapter } from '../infrastructure/gemini/gemini-dm.adapter';

@Injectable()
export class GameService {
  constructor(
    private readonly store: InMemoryGameStore,
    private readonly dm: GeminiDmAdapter,
  ) {}

  async createSession(): Promise<PublicGameState> {
    this.dm.resetCircuitBreaker();
    const session = createEmptySession(uuid());
    initFloorGrid(session);
    syncStoryBeat(session);

    for (const line of introLines()) {
      appendChronicle(session, line);
    }

    const { data, source, online } = await this.dm.askDm(session, 'FLOOR', {
      floor: session.floor,
    });
    session.floorTheme = String(data.theme || 'Donjon');
    session.floorEmoji = String(data.emoji || '🏰');
    session.floorMood = String(data.mood || '');
    session.floorThreat = String(data.threat || '');
    session.lastSource = source;
    session.omen = {
      text: String(data.omen || 'Un présage trouble l’air.'),
      trigger: String(data.omen_trigger || 'TREASURE'),
      reward: Number(data.omen_reward_gold) || 12,
      done: false,
    };
    session.memory.themes.push(session.floorTheme);
    appendChronicle(session, `${session.floorEmoji} Bienvenue dans « ${session.floorTheme} ».`);
    appendChronicle(session, session.floorMood);
    appendChronicle(session, `⚠ ${session.floorThreat}`);
    appendChronicle(session, `🔮 Présage : ${session.omen.text}`);
    if (!online) appendChronicle(session, `Mode spectral : ${source}`);

    this.store.save(session);
    return toPublicState(session);
  }

  getSession(id: string): PublicGameState {
    return toPublicState(this.require(id));
  }

  async explore(id: string, body: ExploreRequest): Promise<PublicGameState> {
    const session = this.require(id);
    if (session.gameOver || session.victory) {
      throw new BadRequestException('Partie terminée');
    }
    if (session.pendingEvent) throw new BadRequestException('Résolvez l’événement en cours');

    const { x, y } = body;
    const cell = cellAt(session, x, y);
    if (!cell) throw new BadRequestException('Case invalide');

    const isPlayer = session.playerX === x && session.playerY === y;
    if (isPlayer && cell.type === 'EXIT') {
      return this.handleExit(id);
    }

    if (cell.revealed) {
      if (!isAdjacent(session.playerX, session.playerY, x, y) && !isPlayer) {
        throw new BadRequestException('Case non adjacente');
      }
      session.playerX = x;
      session.playerY = y;
      session.exploreStreak = 0;
      if (cell.type === 'EXIT') return this.handleExit(id);
      if (!cell.eventApplied && cell.type && cell.type !== 'START') {
        const pending: RoomEvent = {
          type: cell.type as RoomEvent['type'],
          title: cell.title || 'Découverte',
          emoji: cell.emoji || '🗝️',
          description: cell.description || '',
          dmWhisper: cell.dmWhisper || '',
          hpChange: 0,
          goldChange: 0,
          keyChange: cell.type === 'KEY' ? 1 : 0,
        };
        session.pendingEvent = pending;
        this.store.save(session);
        return toPublicState(session);
      }
      this.store.save(session);
      return toPublicState(session);
    }

    if (!isAdjacent(session.playerX, session.playerY, x, y)) {
      throw new BadRequestException('Case non adjacente');
    }

    let { event, source } = await this.dm.generateRoom(session, x, y);
    if (session.buffs.rerollNextRoom) {
      session.buffs.rerollNextRoom = false;
      const savedBias = session.buffs.nextRoomBias;
      session.buffs.nextRoomBias = null;
      const reroll = await this.dm.generateRoom(session, x, y);
      session.buffs.nextRoomBias = savedBias;
      event = reroll.event;
      source = reroll.source;
      appendChronicle(session, '🎲 Charme de relance : l’événement change.');
    }
    session.lastSource = source;
    cell.revealed = true;
    session.playerX = x;
    session.playerY = y;
    session.roomsExplored += 1;
    session.exploreStreak += 1;
    session.pendingEvent = event;
    cell.type = event.type as typeof cell.type;
    cell.emoji = event.emoji;
    cell.title = event.title;
    cell.description = event.description;
    cell.dmWhisper = event.dmWhisper;
    appendChronicle(session, `${event.emoji} ${event.title} — ${event.description}`);
    onExploreProgress(session);
    await this.maybeStreakComment(session);
    this.store.save(session);
    return toPublicState(session);
  }

  async purchase(
    id: string,
    body: ShopPurchaseRequest,
  ): Promise<{ state: PublicGameState; message: string }> {
    const session = this.require(id);
    if (session.gameOver || session.victory) throw new BadRequestException('Partie terminée');

    const item = findShopItem(body.itemId);
    if (!item) throw new BadRequestException('Article inconnu');
    if (session.gold < item.cost) throw new BadRequestException('Or insuffisant');

    if (item.id === 'wish') {
      if (body.wishBias !== 'TREASURE' && body.wishBias !== 'HEAL') {
        throw new BadRequestException('Choisissez Trésor ou Soin pour l’injonction');
      }
      session.gold -= item.cost;
      const message = applyWish(session, body.wishBias);
      appendChronicle(session, `${item.emoji} Acheté : ${item.name} (−${item.cost}◇)`);
      this.store.save(session);
      return { state: toPublicState(session), message };
    }

    session.gold -= item.cost;
    let message = '';

    try {
      if (item.id === 'lantern') {
        const result = applyLantern(session);
        if (!result.ok) throw new BadRequestException(result.message);
        message = result.message;
      } else if (item.id === 'sonar') {
        message = sonarMessage(session);
        appendChronicle(session, `📡 ${message}`);
      } else if (item.id === 'reroll') {
        if (session.pendingEvent) {
          const savedBias = session.buffs.nextRoomBias;
          session.buffs.nextRoomBias = null;
          const { event, source } = await this.dm.generateRoom(
            session,
            session.playerX,
            session.playerY,
          );
          session.buffs.nextRoomBias = savedBias;
          session.pendingEvent = event;
          session.lastSource = source;
          syncPendingToCell(session);
          appendChronicle(session, '🎲 Charme de relance : l’événement change.');
          message = `${event.emoji} ${event.title} — ${event.description}`;
        } else {
          message = applyRerollBuff(session);
        }
      } else if (item.id === 'pact') {
        message = applyPact(session);
      } else if (item.id === 'audience') {
        const { data, source, online } = await this.dm.askDm(session, 'NARRATION', {
          action: 'accept',
          title: 'Audience',
          type: 'EMPTY',
          outcome: 'le joueur paie pour un secret sur l’étage',
        });
        session.lastSource = source;
        message = String(data.line || 'Le Maître murmure un secret.');
        appendChronicle(session, `🗣️ ${message}`);
        if (!online) appendChronicle(session, `Mode spectral : ${source}`);
      } else if (item.id === 'smoke') {
        message = applySmoke(session);
      } else if (item.id === 'temper') {
        message = applyTemper(session);
      } else {
        throw new BadRequestException('Article non supporté');
      }
    } catch (err) {
      session.gold += item.cost;
      throw err;
    }

    appendChronicle(session, `${item.emoji} Acheté : ${item.name} (−${item.cost}◇)`);
    this.store.save(session);
    return { state: toPublicState(session), message };
  }

  async resolve(
    id: string,
    choice: ResolveChoice,
    riddleChoice?: number,
    forkChoice?: number,
    bargainChoice?: 'accept' | 'refuse',
  ): Promise<PublicGameState> {
    const session = this.require(id);
    const event = session.pendingEvent;
    if (!event) throw new BadRequestException('Aucun événement en cours');
    if (session.gameOver || session.victory) throw new BadRequestException('Partie terminée');

    if (event.type === 'MINIBOSS' || event.type === 'BOSS') {
      return this.resolveBoss(session, choice);
    }

    if (event.type === 'RIDDLE') {
      const meta = session.pendingRiddleMeta;
      if (!meta) throw new BadRequestException('Énigme invalide');
      if (riddleChoice === undefined || riddleChoice < 0 || riddleChoice > 2) {
        throw new BadRequestException('Choisissez une réponse (0, 1 ou 2)');
      }
      applyRiddleAnswer(session, meta, riddleChoice);
      session.pendingEvent = null;
      session.pendingRiddleMeta = null;

      if (session.gameOver) {
        const { data, source } = await this.dm.askDm(session, 'EPITAPH', {});
        session.lastSource = source;
        appendChronicle(session, `💀 ${String(data.epitaph)}`);
      }

      this.store.save(session);
      return toPublicState(session);
    }

    if (event.type === 'FORK') {
      const meta = session.pendingForkMeta;
      if (!meta) throw new BadRequestException('Carrefour invalide');
      if (forkChoice !== 0 && forkChoice !== 1) {
        throw new BadRequestException('Choisissez un chemin (0 ou 1)');
      }
      applyForkChoice(session, meta, forkChoice);
      session.pendingEvent = null;
      session.pendingForkMeta = null;

      if (session.gameOver) {
        const { data, source } = await this.dm.askDm(session, 'EPITAPH', {});
        session.lastSource = source;
        appendChronicle(session, `💀 ${String(data.epitaph)}`);
      }

      this.store.save(session);
      return toPublicState(session);
    }

    if (event.type === 'BARGAIN') {
      const meta = session.pendingBargainMeta;
      if (!meta) throw new BadRequestException('Pacte invalide');
      if (bargainChoice !== 'accept' && bargainChoice !== 'refuse') {
        throw new BadRequestException('Accepter ou refuser le pacte');
      }
      applyBargainChoice(session, meta, bargainChoice);
      session.pendingEvent = null;
      session.pendingBargainMeta = null;
      this.store.save(session);
      return toPublicState(session);
    }

    let action: string = choice;
    if (choice === 'flee') {
      if (session.buffs.nextFleeFree) {
        session.buffs.nextFleeFree = false;
        appendChronicle(session, '💨 Fuite sans dégâts.');
      } else {
        applyRoomChanges(session, event, { fleeMultiplier: 0.4 });
      }
      adjustMood(session, 'flee', event.type);
      onFleeResolved(session);
    } else if (choice === 'fight') {
      applyRoomChanges(session, event, { isFight: true });
      adjustMood(session, 'fight', event.type);
      this.checkOmen(session, event.type);
      onFightResolved(session);
    } else {
      if (event.type === 'KEY') {
        event.keyChange = Math.max(1, event.keyChange || 0);
      }
      applyRoomChanges(session, event);
      if (event.type === 'KEY') action = 'key';
      adjustMood(session, action, event.type);
      this.checkOmen(session, event.type);
      if (event.type === 'KEY') {
        await this.maybeDoorTaunt(session);
      }
    }

    const cell = cellAt(session, session.playerX, session.playerY);
    if (cell) cell.eventApplied = true;
    session.pendingEvent = null;

    if (session.gameOver) {
      const { data, source } = await this.dm.askDm(session, 'EPITAPH', {});
      session.lastSource = source;
      appendChronicle(session, `💀 ${String(data.epitaph)}`);
    } else {
      await this.maybeLowHpAlert(session);
      const bargained = await this.maybeBargain(session);
      const { data } = await this.dm.askDm(session, 'NARRATION', {
        action,
        title: event.title,
        type: event.type,
      });
      if (data.line) appendChronicle(session, `🎭 ${String(data.line)}`);
      if (!bargained && choice !== 'flee') {
        const forked = await this.maybeFork(session);
        if (!forked) await this.maybeOfferRiddle(session);
      }
    }

    this.store.save(session);
    return toPublicState(session);
  }

  async exitFloor(id: string): Promise<PublicGameState> {
    const session = this.require(id);
    if (session.victory || session.gameOver) {
      throw new BadRequestException('Partie terminée');
    }
    if (session.keys < 1) {
      appendChronicle(session, '🚪 La porte refuse. Il faut une clé.');
      this.store.save(session);
      return toPublicState(session);
    }

    if (isBossFloor(session.floor)) {
      const bossCleared =
        (session.floor === MINIBOSS_FLOOR && session.minibossDefeated) ||
        (session.floor === FINAL_BOSS_FLOOR && session.victory);
      if (!bossCleared) {
        return this.startBossEncounter(session);
      }
    }

    if (session.floor >= CAMPAIGN_FLOORS) {
      appendChronicle(session, '🚪 Plus d’étage au-delà. Vainquez le Maître.');
      this.store.save(session);
      return toPublicState(session);
    }

    const { data, source } = await this.dm.askDm(session, 'VERDICT', {});
    session.lastSource = source;
    const bonus = Number(data.bonus_gold) || 10;
    session.gold += bonus;
    const title = String(data.title || 'Survivant');
    session.legendTitle = title;
    session.memory.titles.push(title);
    appendChronicle(
      session,
      `📜 « ${title} » — ${String(data.verdict)} (+${bonus}◇)`,
    );

    session.floor += 1;
    if (session.floor > CAMPAIGN_FLOORS) {
      session.floor = CAMPAIGN_FLOORS;
    }
    session.hp = clamp(session.hp + 20, 0, session.maxHp);
    session.armor = Math.min(session.armor + 1, 10);
    initFloorGrid(session);
    syncStoryBeat(session);

    const floor = await this.dm.askDm(session, 'FLOOR', { floor: session.floor });
    session.floorTheme = String(floor.data.theme || 'Donjon');
    session.floorEmoji = String(floor.data.emoji || '🏰');
    session.floorMood = String(floor.data.mood || '');
    session.floorThreat = String(floor.data.threat || '');
    session.omen = {
      text: String(floor.data.omen || 'Un présage…'),
      trigger: String(floor.data.omen_trigger || 'TREASURE'),
      reward: Number(floor.data.omen_reward_gold) || 12,
      done: false,
    };
    session.memory.themes.push(session.floorTheme);
    appendChronicle(session, `📖 ${session.storyTitle} — ${session.storyBeat}`);
    appendChronicle(session, `${session.floorEmoji} « ${session.floorTheme} »`);
    appendChronicle(session, `🔮 ${session.omen.text}`);

    this.store.save(session);
    return toPublicState(session);
  }

  private async handleExit(id: string): Promise<PublicGameState> {
    return this.exitFloor(id);
  }

  private async startBossEncounter(
    session: ReturnType<typeof this.require>,
  ): Promise<PublicGameState> {
    if (session.boss && !session.boss.defeated) {
      session.pendingEvent = bossPendingEvent(session.boss);
      this.store.save(session);
      return toPublicState(session);
    }

    const boss = createBossFight(session.floor);
    session.boss = boss;
    session.pendingEvent = bossPendingEvent(boss);
    appendChronicle(
      session,
      `${boss.emoji} Confrontation : ${boss.title} — phase ${boss.phase}/${boss.maxPhases}`,
    );

    const { data, source } = await this.dm.askDm(session, 'BOSS', {
      kind: boss.kind,
      title: boss.title,
      phase: boss.phase,
    });
    session.lastSource = source;
    const line = String(data.line || 'Le combat commence.');
    appendChronicle(session, `🎭 ${line}`);
    if (data.dm_whisper) {
      session.lastWhisper = String(data.dm_whisper);
    }

    this.store.save(session);
    return toPublicState(session);
  }

  private async resolveBoss(
    session: ReturnType<typeof this.require>,
    choice: ResolveChoice,
  ): Promise<PublicGameState> {
    if (choice !== 'fight' && choice !== 'flee') {
      throw new BadRequestException('Combattre ou fuir');
    }

    const bossKind = session.boss?.kind;
    const result = applyBossFight(session, choice);

    if (session.gameOver) {
      const { data, source } = await this.dm.askDm(session, 'EPITAPH', {});
      session.lastSource = source;
      appendChronicle(session, `💀 ${String(data.epitaph)}`);
      appendChronicle(session, '🎭 Le Maître a gagné.');
      this.store.save(session);
      return toPublicState(session);
    }

    if (result.justDefeated) {
      if (bossKind === 'MINIBOSS') {
        appendChronicle(session, postMinibossRevelation());
        session.lastWhisper = 'Tu as brisé un masque. Le vrai rit plus bas.';
        const { data, source } = await this.dm.askDm(session, 'BOSS', {
          kind: 'MINIBOSS',
          outcome: 'defeated',
        });
        session.lastSource = source;
        if (data.line) appendChronicle(session, `🎭 ${String(data.line)}`);
        // Avance vers l’étage 5 après mini-boss
        session.keys = Math.max(session.keys, 1);
        this.store.save(session);
        return this.advanceAfterBoss(session);
      }

      // Boss final vaincu
      session.victory = true;
      session.pendingEvent = null;
      session.boss = null;
      const ending = await this.dm.askDm(session, 'ENDING', {});
      session.lastSource = ending.source;
      const epilogue = String(
        ending.data.epilogue ||
          'Le donjon s’ouvre. Tu sors — libre. Le Maître n’est plus qu’un écho.',
      );
      const legend = String(ending.data.title || 'Briseur de Maîtres');
      session.endingText = epilogue;
      session.legendTitle = legend;
      session.memory.titles.push(legend);
      appendChronicle(session, `🏆 Victoire — « ${legend} »`);
      appendChronicle(session, `📜 ${epilogue}`);
      this.store.save(session);
      return toPublicState(session);
    }

    if (result.phaseChanged && session.boss) {
      const { data, source } = await this.dm.askDm(session, 'BOSS_PHASE', {
        kind: session.boss.kind,
        phase: session.boss.phase,
        title: session.boss.title,
      });
      session.lastSource = source;
      if (data.line) appendChronicle(session, `🎭 ${String(data.line)}`);
    } else if (choice === 'fight' && session.boss) {
      const { data, source } = await this.dm.askDm(session, 'BOSS', {
        kind: session.boss.kind,
        phase: session.boss.phase,
        title: session.boss.title,
        outcome: result.message,
      });
      session.lastSource = source;
      if (data.line) appendChronicle(session, `🎭 ${String(data.line)}`);
    }

    this.store.save(session);
    return toPublicState(session);
  }

  private async advanceAfterBoss(
    session: ReturnType<typeof this.require>,
  ): Promise<PublicGameState> {
    if (session.floor >= CAMPAIGN_FLOORS) {
      this.store.save(session);
      return toPublicState(session);
    }

    const { data, source } = await this.dm.askDm(session, 'VERDICT', {});
    session.lastSource = source;
    const bonus = Number(data.bonus_gold) || 15;
    session.gold += bonus;
    const title = String(data.title || 'Briseur de Masques');
    session.legendTitle = title;
    session.memory.titles.push(title);
    appendChronicle(
      session,
      `📜 « ${title} » — ${String(data.verdict)} (+${bonus}◇)`,
    );

    session.floor += 1;
    session.hp = clamp(session.hp + 20, 0, session.maxHp);
    session.armor = Math.min(session.armor + 1, 10);
    initFloorGrid(session);
    syncStoryBeat(session);

    const floor = await this.dm.askDm(session, 'FLOOR', { floor: session.floor });
    session.floorTheme = String(floor.data.theme || 'Donjon');
    session.floorEmoji = String(floor.data.emoji || '🏰');
    session.floorMood = String(floor.data.mood || '');
    session.floorThreat = String(floor.data.threat || '');
    session.omen = {
      text: String(floor.data.omen || 'Un présage…'),
      trigger: String(floor.data.omen_trigger || 'TREASURE'),
      reward: Number(floor.data.omen_reward_gold) || 12,
      done: false,
    };
    session.memory.themes.push(session.floorTheme);
    appendChronicle(session, `📖 ${session.storyTitle} — ${session.storyBeat}`);
    appendChronicle(session, `${session.floorEmoji} « ${session.floorTheme} »`);
    appendChronicle(session, `🔮 ${session.omen.text}`);

    this.store.save(session);
    return toPublicState(session);
  }

  async dmAction(
    id: string,
    kind: DmKind,
    question?: string,
  ): Promise<PublicGameState> {
    const session = this.require(id);
    if ((session.gameOver || session.victory) && kind !== 'EPITAPH') {
      throw new BadRequestException('Partie terminée');
    }

    if (kind === 'HINT') {
      if (session.oracleUsedThisFloor) throw new BadRequestException('Oracle déjà utilisé');
      if (session.gold < ORACLE_COST) throw new BadRequestException('Or insuffisant');
      session.gold -= ORACLE_COST;
      session.oracleUsedThisFloor = true;
      const { data, source } = await this.dm.askDm(session, 'HINT', {});
      session.lastSource = source;
      appendChronicle(session, `🔮 ${String(data.hint)}`);
    } else if (kind === 'CHAT') {
      if (session.gold < 2) throw new BadRequestException('Or insuffisant');
      session.gold -= 2;
      const { data, source } = await this.dm.askDm(session, 'CHAT', { question });
      session.lastSource = source;
      appendChronicle(session, `🗣️ ${question}`);
      appendChronicle(session, `🎭 ${String(data.reply)}`);
    } else if (kind === 'FATE') {
      if (session.gold < 4) throw new BadRequestException('Or insuffisant');
      session.gold -= 4;
      const { data, source } = await this.dm.askDm(session, 'FATE', {});
      session.lastSource = source;
      const effect = String(data.effect || 'gold');
      const value = Number(data.value) || 8;
      if (effect === 'gold') session.gold += value;
      else if (effect === 'heal') session.hp = clamp(session.hp + value, 0, session.maxHp);
      else if (effect === 'damage') {
        session.hp = clamp(session.hp - value, 0, session.maxHp);
        if (session.hp <= 0) session.gameOver = true;
      } else if (effect === 'curse') session.buffs.nextTrapAmp = true;
      else if (effect === 'reveal') {
        for (const c of session.cells) {
          if (
            !c.revealed &&
            isAdjacent(session.playerX, session.playerY, c.x, c.y)
          ) {
            c.revealed = true;
            c.type = 'EMPTY';
            c.emoji = '👁️';
            c.title = 'Zone entrevue';
            c.description = 'Révélée par les dés.';
            c.eventApplied = true;
          }
        }
        ensureKeyReachable(session);
      }
      appendChronicle(session, `🎲 ${String(data.title || 'Destin')} — ${String(data.line || '')}`);
    } else if (kind === 'CHALLENGE') {
      if (session.pendingEvent) {
        throw new BadRequestException('Résolvez l’événement en cours avant un défi');
      }
      if (isChallengeActive(session.challenge)) {
        appendChronicle(session, `⚔️ Défi en cours : ${session.challenge!.brief}`);
      } else {
        const { data, source } = await this.dm.askDm(session, 'CHALLENGE', {});
        session.lastSource = source;
        session.challenge = normalizeChallenge(data);
        appendChronicle(
          session,
          `⚔️ Défi : ${session.challenge.title} — ${session.challenge.brief}`,
        );
      }
    } else if (kind === 'RIDDLE') {
      await this.startRiddle(session, { free: false });
    } else if (kind === 'WHISPER') {
      const { data, source } = await this.dm.askDm(session, 'WHISPER', {});
      session.lastSource = source;
      const whisper = normalizeWhisper(data);
      session.lastWhisper = whisper;
      appendChronicle(session, `💨 ${whisper}`);
    } else {
      const { data, source } = await this.dm.askDm(session, kind, { question });
      session.lastSource = source;
      const line = String(data.line || data.reply || data.whisper || JSON.stringify(data));
      appendChronicle(session, `🎭 ${line}`);
    }

    this.store.save(session);
    return toPublicState(session);
  }

  private async maybeLowHpAlert(
    session: ReturnType<typeof this.require>,
  ): Promise<void> {
    if (session.dramaAlertUsed || session.hp > 30 || session.hp <= 0) return;
    const { data, source } = await this.dm.askDm(session, 'ALERT', {});
    session.lastSource = source;
    applyAlertLine(session, normalizeLine(data, 'Tes PV s’effritent…'));
  }

  private async maybeDoorTaunt(
    session: ReturnType<typeof this.require>,
  ): Promise<void> {
    if (session.doorTauntDone || session.gameOver) return;
    const { data, source } = await this.dm.askDm(session, 'DOOR_TAUNT', {});
    session.lastSource = source;
    applyDoorTauntLine(
      session,
      normalizeLine(data, `La clé brûle. La porte de « ${session.floorTheme} » attend.`),
    );
  }

  private async maybeStreakComment(
    session: ReturnType<typeof this.require>,
  ): Promise<void> {
    const count = session.exploreStreak;
    if (!shouldCommentStreak(count) || session.gameOver) return;
    const { data, source } = await this.dm.askDm(session, 'NARRATION', {
      action: 'accept',
      title: 'Exploration',
      type: 'EMPTY',
      outcome: `série de ${count} cases explorées d’affilée`,
    });
    session.lastSource = source;
    applyStreakLine(session, count, String(data.line || 'Continue…'));
  }

  private async maybeBargain(
    session: ReturnType<typeof this.require>,
  ): Promise<boolean> {
    if (
      session.bargainUsedThisFloor ||
      session.gameOver ||
      session.pendingEvent ||
      session.hp > 25 ||
      session.hp <= 0 ||
      session.gold < 4
    ) {
      return false;
    }

    session.bargainUsedThisFloor = true;
    const { data, source } = await this.dm.askDm(session, 'BARGAIN', {});
    session.lastSource = source;
    const normalized = normalizeBargain(data, session);
    if (!normalized) {
      appendChronicle(session, '🕯️ Le Maître retire son pacte — trop pauvre.');
      return false;
    }

    session.pendingEvent = normalized.publicEvent;
    session.pendingBargainMeta = normalized.meta;
    appendChronicle(
      session,
      `🕯️ Pacte proposé : ${normalized.meta.costGold}◇ pour +${normalized.meta.healHp} PV`,
    );
    return true;
  }

  private async maybeFork(
    session: ReturnType<typeof this.require>,
  ): Promise<boolean> {
    if (session.gameOver || session.pendingEvent) return false;
    if (Math.random() > 0.28) return false;

    const { data, source } = await this.dm.askDm(session, 'FORK', {});
    session.lastSource = source;
    const { publicEvent, meta } = normalizeFork(data);
    session.pendingEvent = publicEvent;
    session.pendingForkMeta = meta;
    appendChronicle(session, `🛤️ ${publicEvent.title} — ${publicEvent.description}`);
    return true;
  }

  private async startRiddle(
    session: ReturnType<typeof this.require>,
    opts: { free: boolean },
  ): Promise<void> {
    if (session.pendingEvent) {
      throw new BadRequestException('Résolvez l’événement en cours');
    }
    if (session.riddleUsedThisFloor) {
      throw new BadRequestException('Une seule énigme par étage');
    }
    if (!opts.free) {
      if (session.gold < RIDDLE_COST) throw new BadRequestException('Or insuffisant');
      session.gold -= RIDDLE_COST;
    } else {
      appendChronicle(session, '🧩 Le Maître propose une énigme gratuite…');
    }

    session.riddleUsedThisFloor = true;
    const { data, source } = await this.dm.askDm(session, 'RIDDLE', {});
    session.lastSource = source;
    const { publicEvent, meta } = normalizeRiddle(data);
    session.pendingEvent = publicEvent;
    session.pendingRiddleMeta = meta;
    appendChronicle(session, `🧩 ${publicEvent.description}`);
  }

  private async maybeOfferRiddle(
    session: ReturnType<typeof this.require>,
  ): Promise<void> {
    if (session.riddleUsedThisFloor || session.pendingEvent || session.gameOver) return;
    if (Math.random() > 0.15) return;
    try {
      await this.startRiddle(session, { free: true });
    } catch {
      /* ignore offer failures */
    }
  }

  private checkOmen(session: ReturnType<typeof this.require>, eventType: string): void {
    const o = session.omen;
    if (!o || o.done) return;
    if (eventType !== o.trigger) return;
    o.done = true;
    session.gold += o.reward;
    appendChronicle(session, `✨ Présage accompli ! +${o.reward}◇`);
  }

  private require(id: string) {
    const session = this.store.get(id);
    if (!session) throw new NotFoundException('Session introuvable');
    return session;
  }
}
