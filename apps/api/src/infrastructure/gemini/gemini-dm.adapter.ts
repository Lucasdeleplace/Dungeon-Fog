import { Injectable } from '@nestjs/common';
import { DmKind, RoomEvent } from '@dungeon-fog/shared';
import { SessionState } from '../../domain/session';
import { generateLocalRoom, localFloorTheme } from '../../domain/rules';
import { guaranteeKeyEvent } from '../../domain/key-guarantee';
import { localChallenge, normalizeChallenge } from '../../domain/challenge';
import { localRiddle, normalizeRiddle } from '../../domain/riddle';
import { localFork, normalizeFork } from '../../domain/fork';
import { localBargain, normalizeBargain } from '../../domain/bargain';
import { localWhisper, normalizeWhisper } from '../../domain/whisper';
import { localAlert, localDoorTaunt, normalizeLine } from '../../domain/drama-extras';
import { arcPromptContext } from '../../domain/campaign';

export interface DmResult<T = Record<string, unknown>> {
  data: T;
  source: string;
  online: boolean;
}

@Injectable()
export class GeminiDmAdapter {
  private apiDisabled = false;
  private disableReason = '';

  private get apiKey(): string {
    return process.env.GEMINI_API_KEY?.trim() || '';
  }

  private get models(): string[] {
    return (process.env.GEMINI_MODELS || 'gemini-3.6-flash,gemini-3.5-flash-lite')
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean);
  }

  private get timeoutMs(): number {
    return Number(process.env.API_TIMEOUT_MS) || 8000;
  }

  resetCircuitBreaker(): void {
    this.apiDisabled = false;
    this.disableReason = '';
  }

  async askDm(
    session: SessionState,
    kind: DmKind,
    ctx: Record<string, unknown> = {},
  ): Promise<DmResult> {
    const offline = (reason: string): DmResult => ({
      data: this.normalize(kind, this.localFor(session, kind, ctx), session, ctx),
      source: `👻 Maître Spectral (${reason})`,
      online: false,
    });

    if (!this.apiKey) return offline('pas de clé');
    if (this.apiDisabled) return offline(this.disableReason || 'API coupée');

    const prompt = this.promptFor(session, kind, ctx);
    for (const model of this.models.slice(0, 2)) {
      try {
        const raw = await this.requestModel(model, prompt);
        return {
          data: this.normalize(kind, raw, session, ctx),
          source: `✨ Gemini · ${model}`,
          online: true,
        };
      } catch {
        /* try next */
      }
    }

    this.apiDisabled = true;
    this.disableReason = 'Gemini indisponible';
    return offline(this.disableReason);
  }

  async generateRoom(
    session: SessionState,
    x: number,
    y: number,
  ): Promise<{ event: RoomEvent; source: string; online: boolean }> {
    // Injonction / biais boutique : génération locale pour garantir le type.
    const bias = session.buffs.nextRoomBias;
    if (bias === 'TREASURE' || bias === 'HEAL') {
      let event = generateLocalRoom(session, x, y);
      event = guaranteeKeyEvent(session, event, x, y);
      return { event, source: '✨ Injonction', online: true };
    }

    const { data, source, online } = await this.askDm(session, 'ROOM', { x, y });
    const event = guaranteeKeyEvent(session, data as unknown as RoomEvent, x, y);
    return { event, source, online };
  }

  private async requestModel(model: string, prompt: string): Promise<Record<string, unknown>> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.95,
            maxOutputTokens: 768,
            responseMimeType: 'application/json',
          },
        }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = body?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('Réponse vide');
      try {
        return JSON.parse(text) as Record<string, unknown>;
      } catch {
        const match = text.match(/\{[\s\S]*\}/);
        if (!match) throw new Error('JSON invalide');
        return JSON.parse(match[0]) as Record<string, unknown>;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  private promptFor(
    session: SessionState,
    kind: DmKind,
    ctx: Record<string, unknown>,
  ): string {
    const base =
      'Tu es le Maître du Donjon, narrateur sombre et ironique. Français. JSON strict, aucun markdown.';
    const snap = `PV=${session.hp}/${session.maxHp}, Or=${session.gold}, Clés=${session.keys}, Étage=${session.floor}/8, Thème="${session.floorTheme}"`;
    const arc = arcPromptContext(session.floor);

    if (kind === 'FLOOR') {
      return `${base}
Invente l'ambiance de l'étage ${ctx.floor ?? session.floor} (campagne 8 étages).
Contexte campagne: ${arc}
État: ${snap}
Format: {"theme":"...","emoji":"🏰","mood":"...","threat":"...","omen":"...","omen_trigger":"TREASURE|TRAP|MONSTER|HEAL|KEY","omen_reward_gold":12}`;
    }
    if (kind === 'ROOM') {
      return `${base}
Génère UN événement de case pour "${session.floorTheme}".
Contexte campagne: ${arc}
État: ${snap}. Case (${ctx.x},${ctx.y}).
type ∈ MONSTER|TREASURE|TRAP|HEAL|KEY|EMPTY
Format: {"type":"...","title":"...","emoji":"...","description":"...","dm_whisper":"...","hp_change":0,"gold_change":0,"key_change":0}`;
    }
    if (kind === 'CHAT') {
      return `${base}
Le joueur demande: "${ctx.question}"
Contexte campagne: ${arc}
Format: {"reply":"..."}`;
    }
    if (kind === 'HINT') {
      return `${base}
Oracle: un indice utile (pas la solution). État: ${snap}
Contexte campagne: ${arc}
Format: {"hint":"..."}`;
    }
    if (kind === 'EPITAPH') {
      return `${base}
Épitaphe mort étage ${session.floor}/8. Le Maître a gagné. Format: {"epitaph":"..."}`;
    }
    if (kind === 'VERDICT') {
      return `${base}
Verdict sortie étage ${session.floor}/8 « ${session.floorTheme} ».
Contexte campagne: ${arc}
Format: {"title":"...","verdict":"...","bonus_gold":12}`;
    }
    if (kind === 'NARRATION') {
      return `${base}
Contexte campagne: ${arc}
Commente: ${ctx.action} / ${ctx.title}${ctx.outcome ? ` / ${ctx.outcome}` : ''}. Format: {"line":"..."}`;
    }
    if (kind === 'CHALLENGE') {
      return `${base}
Propose un défi jouable sur l'étage « ${session.floorTheme} ».
goal ∈ explore_3 (explorer 3 cases), fight_1 (gagner 1 combat), no_flee (ne pas fuir pendant 2 rencontres).
Format: {"title":"nom court","brief":"1 phrase claire","goal":"explore_3","reward_gold":15,"taunt":"phrase moqueuse"}`;
    }
    if (kind === 'RIDDLE') {
      return `${base}
Invent une énigme jouable liée à « ${session.floorTheme} ».
3 réponses courtes, exact UNA seule correcte (index 0..2).
Format: {"riddle":"énigme","choices":["A","B","C"],"correct":0,"reward_gold":10,"reward_hp":0,"success":"phrase victoire","fail":"phrase échec"}`;
    }
    if (kind === 'FORK') {
      return `${base}
Carrefour narratif dans « ${session.floorTheme} ».
Propose 2 choix avec effets: gold|heal|damage|curse et value numérique.
Format: {"title":"...","prompt":"1 phrase","dm_whisper":"...","choice_a":{"label":"...","effect":"gold","value":8,"result":"phrase"},"choice_b":{"label":"...","effect":"damage","value":12,"result":"phrase"}}`;
    }
    if (kind === 'BARGAIN') {
      return `${base}
Le joueur agonise (PV bas) dans « ${session.floorTheme} ». Propose un pacte de miséricorde.
Contexte campagne: ${arc}
Format: {"title":"Pacte…","pitch":"offre claire","cost_gold":8,"heal_hp":22,"refuse_line":"phrase si refus","accept_line":"phrase si accepté","dm_whisper":"murmure"}`;
    }
    if (kind === 'WHISPER') {
      return `${base}
Murmure ambiant du Maître pendant l'exploration de « ${session.floorTheme} ».
Contexte campagne: ${arc}
État: ${snap}
Format: {"whisper":"1 phrase courte (max 90 car.), inquiétante ou moqueuse"}`;
    }
    if (kind === 'ALERT') {
      return `${base}
Le joueur est presque mort (PV bas) dans « ${session.floorTheme} ».
Contexte campagne: ${arc}
Format: {"line":"1 phrase urgente et cruelle du Maître"}`;
    }
    if (kind === 'DOOR_TAUNT') {
      return `${base}
Le joueur vient d'obtenir la clé de « ${session.floorTheme} ». Moque-toi / menace la sortie.
Contexte campagne: ${arc}
Format: {"line":"1 phrase sur la porte et la clé"}`;
    }
    if (kind === 'BOSS') {
      return `${base}
Confrontation boss. kind=${ctx.kind || session.boss?.kind}, titre=${ctx.title || session.boss?.title}, phase=${ctx.phase || session.boss?.phase}.
Outcome: ${ctx.outcome || 'début'}.
Contexte campagne: ${arc}
État: ${snap}
Format: {"line":"1-2 phrases théâtrales","dm_whisper":"murmure court"}`;
    }
    if (kind === 'BOSS_PHASE') {
      return `${base}
Nouvelle phase du boss ${ctx.title || session.boss?.title} — phase ${ctx.phase}.
Contexte campagne: ${arc}
Format: {"line":"révélation / taunt de phase"}`;
    }
    if (kind === 'ENDING') {
      return `${base}
Le joueur a vaincu le Maître du Donjon (étage 8). Épilogue de liberté.
Légende: ${session.legendTitle || 'Briseur de Maîtres'}
Format: {"title":"titre de légende court","epilogue":"2-3 phrases d'épilogue"}`;
    }
    if (kind === 'STORY_BEAT') {
      return `${base}
Beat d'histoire: ${session.storyBeat}
Format: {"line":"variation courte du beat"}`;
    }
    return `${base}\nÉtat: ${snap}\nContexte: ${arc}\nFormat: {"line":"..."}`;
  }

  private localFor(
    session: SessionState,
    kind: DmKind,
    ctx: Record<string, unknown>,
  ): Record<string, unknown> {
    if (kind === 'FLOOR') {
      const f = localFloorTheme(Number(ctx.floor) || session.floor);
      return {
        theme: f.theme,
        emoji: f.emoji,
        mood: f.mood,
        threat: f.threat,
        omen: f.omen,
        omen_trigger: f.omenTrigger,
        omen_reward_gold: f.omenReward,
      };
    }
    if (kind === 'ROOM') {
      const ev = generateLocalRoom(session, Number(ctx.x), Number(ctx.y));
      return {
        type: ev.type,
        title: ev.title,
        emoji: ev.emoji,
        description: ev.description,
        dm_whisper: ev.dmWhisper,
        hp_change: ev.hpChange,
        gold_change: ev.goldChange,
        key_change: ev.keyChange,
      };
    }
    if (kind === 'CHAT') {
      return {
        reply: `Dans « ${session.floorTheme} », ta question m’amuse. Continue. Je regarde.`,
      };
    }
    if (kind === 'HINT') {
      return {
        hint: session.keys > 0
          ? 'La porte en (4,4) t’attend — mais le chemin n’est pas sûr.'
          : 'La clé pulse là où la brume est plus dense… vers le nord-est.',
      };
    }
    if (kind === 'EPITAPH') {
      return {
        epitaph: `Ici repose un explorateur de « ${session.floorTheme} », étage ${session.floor}.`,
      };
    }
    if (kind === 'VERDICT') {
      return {
        title: 'Marcheur de Brume',
        verdict: `Étage ${session.floor} classé. Tu quittes « ${session.floorTheme} ».`,
        bonus_gold: 10 + Math.floor(session.hp / 20),
      };
    }
    if (kind === 'FATE') {
      return {
        title: 'Éclat chanceux',
        line: 'Les dés rient avec toi.',
        effect: 'gold',
        value: 10,
      };
    }
    if (kind === 'CHALLENGE') {
      const c = localChallenge();
      return {
        title: c.title,
        brief: c.brief,
        goal: c.goal,
        reward_gold: c.rewardGold,
        taunt: c.taunt,
      };
    }
    if (kind === 'RIDDLE') {
      return localRiddle(session);
    }
    if (kind === 'FORK') {
      return localFork();
    }
    if (kind === 'BARGAIN') {
      return localBargain(session);
    }
    if (kind === 'WHISPER') {
      return localWhisper(session);
    }
    if (kind === 'ALERT') {
      return localAlert();
    }
    if (kind === 'DOOR_TAUNT') {
      return localDoorTaunt(session);
    }
    if (kind === 'BOSS') {
      const phase = Number(ctx.phase) || session.boss?.phase || 1;
      const lines =
        ctx.kind === 'MINIBOSS' || session.boss?.kind === 'MINIBOSS'
          ? [
              'Mon Reflet te barre la route. Brise le verre — ou reste.',
              'Le masque ricane. Chaque coup te rapproche de moi.',
              'Tu as brisé un reflet. Amusant. Le vrai attend plus bas.',
            ]
          : [
              'Tu es descendu pour moi. Parfait. Commençons.',
              'Le donjon pulse avec mon pouls. Encore.',
              'Je suis le plafond, le sol, la clé. Tu ne sors pas.',
            ];
      return {
        line: lines[Math.min(phase - 1, lines.length - 1)],
        dm_whisper: phase >= 3 ? 'Plus de masque.' : 'Je te vois.',
      };
    }
    if (kind === 'BOSS_PHASE') {
      const phase = Number(ctx.phase) || 2;
      if (session.boss?.kind === 'MINIBOSS' || ctx.kind === 'MINIBOSS') {
        return { line: 'Le verre se fissure — et rit encore plus fort.' };
      }
      if (phase === 2) return { line: 'Le masque tombe. Mon vrai visage sourit.' };
      return { line: 'Je suis le donjon. Tu n’échapperas pas.' };
    }
    if (kind === 'ENDING') {
      return {
        title: 'Briseur de Maîtres',
        epilogue:
          'Le Maître s’effondre en poussière de brume. Les portes s’ouvrent. Tu sors — libre, meurtri, légendaire.',
      };
    }
    if (kind === 'STORY_BEAT') {
      return { line: session.storyBeat };
    }
    return { line: 'Le Maître observe en silence.' };
  }

  private normalize(
    kind: DmKind,
    raw: Record<string, unknown>,
    session: SessionState,
    ctx: Record<string, unknown>,
  ): Record<string, unknown> {
    if (kind === 'ROOM') {
      const type = String(raw.type || 'EMPTY').toUpperCase();
      let event: RoomEvent = {
        type: (type as RoomEvent['type']) || 'EMPTY',
        title: String(raw.title || 'Lieu').slice(0, 56),
        emoji: String(raw.emoji || '❓').slice(0, 4),
        description: String(raw.description || '…').slice(0, 280),
        dmWhisper: String(raw.dm_whisper ?? raw.dmWhisper ?? '').slice(0, 220),
        hpChange: Number(raw.hp_change ?? raw.hpChange) || 0,
        goldChange: Number(raw.gold_change ?? raw.goldChange) || 0,
        keyChange: Number(raw.key_change ?? raw.keyChange) || 0,
      };
      if (event.type === 'KEY') event.keyChange = 1;
      event = guaranteeKeyEvent(session, event, Number(ctx.x), Number(ctx.y));
      return event as unknown as Record<string, unknown>;
    }
    if (kind === 'FLOOR') {
      return {
        theme: String(raw.theme || 'Donjon').slice(0, 64),
        emoji: String(raw.emoji || '🏰'),
        mood: String(raw.mood || ''),
        threat: String(raw.threat || ''),
        omen: String(raw.omen || ''),
        omen_trigger: String(raw.omen_trigger || 'TREASURE'),
        omen_reward_gold: Number(raw.omen_reward_gold) || 12,
      };
    }
    if (kind === 'CHAT') return { reply: String(raw.reply || '…') };
    if (kind === 'HINT') return { hint: String(raw.hint || '…') };
    if (kind === 'EPITAPH') return { epitaph: String(raw.epitaph || '…') };
    if (kind === 'VERDICT') {
      return {
        title: String(raw.title || 'Survivant'),
        verdict: String(raw.verdict || ''),
        bonus_gold: Number(raw.bonus_gold) || 10,
      };
    }
    if (kind === 'CHALLENGE') {
      const c = normalizeChallenge(raw);
      return {
        title: c.title,
        brief: c.brief,
        goal: c.goal,
        reward_gold: c.rewardGold,
        taunt: c.taunt,
      };
    }
    if (kind === 'RIDDLE') {
      const { publicEvent, meta } = normalizeRiddle(raw);
      return {
        riddle: publicEvent.description,
        choices: publicEvent.riddleChoices,
        correct: meta.correct,
        reward_gold: meta.rewardGold,
        reward_hp: meta.rewardHp,
        success: meta.success,
        fail: meta.fail,
      };
    }
    if (kind === 'FORK') {
      const { publicEvent, meta } = normalizeFork(raw);
      return {
        title: publicEvent.title,
        prompt: publicEvent.description,
        dm_whisper: publicEvent.dmWhisper,
        choice_a: meta.a,
        choice_b: meta.b,
      };
    }
    if (kind === 'BARGAIN') {
      const normalized = normalizeBargain(raw, session);
      if (!normalized) {
        return localBargain(session);
      }
      return {
        title: normalized.publicEvent.title,
        pitch: String(raw.pitch || 'Or contre sang.'),
        cost_gold: normalized.meta.costGold,
        heal_hp: normalized.meta.healHp,
        refuse_line: normalized.meta.refuseLine,
        accept_line: normalized.meta.acceptLine,
        dm_whisper: normalized.publicEvent.dmWhisper,
      };
    }
    if (kind === 'WHISPER') {
      return { whisper: normalizeWhisper(raw) };
    }
    if (kind === 'ALERT' || kind === 'DOOR_TAUNT' || kind === 'NARRATION' || kind === 'BOSS_PHASE' || kind === 'STORY_BEAT') {
      return { line: normalizeLine(raw, '…') };
    }
    if (kind === 'BOSS') {
      return {
        line: normalizeLine(raw, 'Le combat continue.'),
        dm_whisper: String(raw.dm_whisper || '').slice(0, 120),
      };
    }
    if (kind === 'ENDING') {
      return {
        title: String(raw.title || 'Briseur de Maîtres').slice(0, 64),
        epilogue: String(raw.epilogue || raw.line || 'Tu es libre.').slice(0, 400),
      };
    }
    return raw;
  }
}
