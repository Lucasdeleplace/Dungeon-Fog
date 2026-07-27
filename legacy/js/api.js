/**
 * Maître du Donjon — appels Gemini multi-rôles + fallback narratif local.
 *
 * Rôles (kind) :
 *  - FLOOR, ROOM, NARRATION, HINT, EPITAPH
 *  - OMEN, CHALLENGE, CHAT, FORK, ALERT
 *  - MOOD, RIDDLE, VERDICT, WHISPER, FATE, BARGAIN, DOOR_TAUNT
 *
 * Dépend de : constants.js, state.js
 * Expose : window.Game.api.{askDM, fetchGeminiEvent, resetCircuitBreaker, isOnline}
 */
(function () {
  'use strict';

  const { CONFIG, FALLBACK_POOL, LOCAL_FLOOR_THEMES } = Game;
  const { clamp } = Game.utils;
  const state = Game.state;

  let apiDisabled = false;
  let apiDisableReason = '';
  let workingModel = null;

  function authHeaders(apiKey) {
    return { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey };
  }

  function disableApi(reason) {
    apiDisabled = true;
    apiDisableReason = reason;
    state.dmOnline = false;
  }

  function parseModelJson(text) {
    try {
      return JSON.parse(text);
    } catch {
      const match = text.match(/\{[\s\S]*\}/);
      if (!match) throw new Error('JSON invalide');
      return JSON.parse(match[0]);
    }
  }

  /** Troncature sûre (emoji + coupe au mot, pas au milieu d’une phrase). */
  function clipText(value, max, fallback = '') {
    const s = String(value ?? fallback ?? '').trim();
    if (!s) return fallback;
    const chars = Array.from(s);
    if (chars.length <= max) return s;
    const hard = chars.slice(0, max).join('');
    const soft = hard.replace(/\s+\S*$/, '').replace(/[,;:\-–—]\s*$/, '');
    if (soft.length >= Math.floor(max * 0.55)) return soft + '…';
    return hard.replace(/\s+$/, '') + '…';
  }

  function clipGlyphs(value, max, fallback = '') {
    const s = String(value ?? fallback ?? '');
    return Array.from(s).slice(0, max).join('') || fallback;
  }

  function memorySnapshot() {
    const m = state.memory || {};
    const themes = (m.themes || []).slice(-3).join(' | ') || 'aucun';
    const titles = (m.titles || []).slice(-3).join(' | ') || 'aucun';
    const deed = m.lastDeed || 'rien de notable';
    return `Mémoire: thèmes récents=[${themes}], titres=[${titles}], dernier exploit="${deed}", humeur=${state.dmMood || 'neutral'}`;
  }

  function playerSnapshot() {
    return `PV=${state.hp}/${state.maxHp}, Or=${state.gold}, Clés=${state.keys}, Armure=${state.armor}, Étage=${state.floor}, Thème="${state.floorTheme || 'inconnu'}", Cases explorées=${state.roomsExplored}. ${memorySnapshot()}`;
  }

  function moodBiasRule() {
    if (state.dmMood === 'cruel') {
      return 'Humeur CRUEL: favorise MONSTER et TRAP (plus durs). Évite HEAL sauf PV très bas.';
    }
    if (state.dmMood === 'fascinated') {
      return 'Humeur FASCINÉ: favorise TREASURE et HEAL. Moins de pièges gratuits.';
    }
    if (state.dmMood === 'annoyed') {
      return 'Humeur AGACÉ: un peu plus de TRAP et EMPTY sarcastiques.';
    }
    return 'Humeur NEUTRE: distribution équilibrée.';
  }

  // ---------- Prompts Gemini ----------

  function promptFor(kind, ctx) {
    const base = `Tu es le Maître du Donjon, narrateur omniscient d'un rogue-like sombre et ironique. Français uniquement. JSON strict, aucun markdown.`;

    if (kind === 'FLOOR') {
      return `${base}
Invente l'ambiance de l'étage ${ctx.floor}.
État: ${playerSnapshot()}
Format exact:
{"theme":"Nom du lieu (3-5 mots)","emoji":"🏰","mood":"1 phrase d'ambiance","threat":"1 phrase de menace","omen":"présage conditionnel court","omen_trigger":"TREASURE|TRAP|MONSTER|HEAL|KEY","omen_reward_gold":12}`;
    }

    if (kind === 'ROOM') {
      const needKey = !state.keySpawned && state.keys < 1;
      const bias = state.buffs?.nextRoomBias;
      const biasRule = bias
        ? `IMPORTANT: le joueur a imposé le type ${bias} (Injonction boutique). type DOIT être ${bias}.`
        : '';
      return `${base}
Génère UN événement de case cohérent avec le thème "${state.floorTheme}" (${state.floorMood}).
État: ${playerSnapshot()}
Case: (${ctx.x},${ctx.y}). Sortie en (4,4).
Règles:
- type ∈ MONSTER|TREASURE|TRAP|HEAL|KEY|EMPTY
- description: 1 phrase courte
- dm_whisper: 1 phrase courte du Maître (sarcasme ou conseil)
- hp_change -35..+30 ; gold_change raisonnable
- key_change: 1 si KEY sinon 0
- ${needKey ? 'Le joueur n\'a PAS de clé: KEY ~25% (obligatoire si peu de cases restent).' : 'Déjà une clé: PAS de KEY.'}
- Difficulté étage ${state.floor}.
- ${moodBiasRule()}
- ${bias && needKey && fogLeftExcluding(ctx.x, ctx.y) <= 1 ? 'IGNORE l\'injonction: tu DOIS mettre type KEY (dernières cases).' : biasRule}
Format:
{"type":"...","title":"...","emoji":"...","description":"...","dm_whisper":"...","hp_change":0,"gold_change":0,"key_change":0}`;
    }

    if (kind === 'NARRATION') {
      return `${base}
Commente brièvement l'action du joueur dans le thème "${state.floorTheme}".
État: ${playerSnapshot()}
Action: ${ctx.action} | Événement: ${ctx.title} (${ctx.type}) | Résultat: ${ctx.outcome}
Format: {"line":"1 phrase du Maître (max 110 caractères)"}`;
    }

    if (kind === 'HINT') {
      return `${base}
Tu es l'Oracle. Donne UN indice utile (jamais la solution exacte) dans le thème "${state.floorTheme}".
État: ${playerSnapshot()}
Position joueur: (${state.playerX},${state.playerY}). Clé trouvée: ${state.keySpawned || state.keys > 0}. Cases révélées: ${ctx.revealedSummary}
Format: {"hint":"1 phrase d'indice mystérieux"}`;
    }

    if (kind === 'EPITAPH') {
      return `${base}
Écris l'épitaphe du joueur mort à l'étage ${state.floor} (${state.floorTheme}), or=${state.gold}.
Format: {"epitaph":"1-2 phrases solennelles ou ironiques"}`;
    }

    if (kind === 'OMEN') {
      return `${base}
Invent un présage pour « ${state.floorTheme} ».
Format: {"omen":"phrase de présage","omen_trigger":"TREASURE|TRAP|MONSTER|HEAL|KEY","omen_reward_gold":10}`;
    }

    if (kind === 'CHALLENGE') {
      return `${base}
Propose un défi jouable sur l'étage « ${state.floorTheme} ».
goal ∈ explore_3 (explorer 3 cases), fight_1 (gagner 1 combat), no_flee (ne pas fuir pendant 2 rencontres).
Format: {"title":"nom court","brief":"1 phrase claire","goal":"explore_3","reward_gold":15,"taunt":"phrase moqueuse"}`;
    }

    if (kind === 'CHAT') {
      return `${base}
Le joueur te parle dans le donjon « ${state.floorTheme} ».
Question: "${ctx.question}"
État: ${playerSnapshot()}
Réponds en Maître (1-2 phrases, ironique, immersif).
Format: {"reply":"..."}`;
    }

    if (kind === 'FORK') {
      return `${base}
Carrefour narratif dans « ${state.floorTheme} ».
Propose 2 choix avec effets: gold|heal|damage|curse et value numérique.
Format: {"title":"...","prompt":"1 phrase","dm_whisper":"...","choice_a":{"label":"...","effect":"gold","value":8,"result":"phrase"},"choice_b":{"label":"...","effect":"damage","value":12,"result":"phrase"}}`;
    }

    if (kind === 'ALERT') {
      return `${base}
Le joueur est presque mort (PV bas) dans « ${state.floorTheme} ».
Format: {"line":"1 phrase urgente et cruelle du Maître"}`;
    }

    if (kind === 'MOOD') {
      return `${base}
Tu commentes ton humeur envers le joueur dans « ${state.floorTheme} ».
Action récente: ${ctx.action || '?'} | type=${ctx.type || '?'} | outcome=${ctx.outcome || '?'}
Humeur actuelle: ${state.dmMood} (score ${state.dmMoodScore}).
mood ∈ fascinated|neutral|annoyed|cruel
Format: {"mood":"neutral","line":"1 phrase courte sur ton humeur","score_delta":0}`;
    }

    if (kind === 'RIDDLE') {
      return `${base}
Invent une énigme jouable liée à « ${state.floorTheme} ».
3 réponses courtes, exact UNA seule correcte (index 0..2).
Format: {"riddle":"énigme","choices":["A","B","C"],"correct":0,"reward_gold":10,"reward_hp":0,"success":"phrase victoire","fail":"phrase échec"}`;
    }

    if (kind === 'VERDICT') {
      return `${base}
Le joueur quitte l'étage ${state.floor} « ${state.floorTheme} ».
État: ${playerSnapshot()}
PV restants=${state.hp}, cases=${state.roomsExplored}, défi=${state.challenge?.done ? 'réussi' : state.challenge?.failed ? 'raté' : 'aucun'}
Donne un titre honorifique ironique + verdict + bonus or 5..25.
Format: {"title":"Titre court","verdict":"1-2 phrases","bonus_gold":12}`;
    }

    if (kind === 'WHISPER') {
      return `${base}
Murmure ambiant du Maître pendant l'exploration de « ${state.floorTheme} ».
État: ${playerSnapshot()}
Format: {"whisper":"1 phrase courte (max 90 car.), inquiétante ou moqueuse"}`;
    }

    if (kind === 'FATE') {
      return `${base}
Le joueur lance les Dés du Destin dans « ${state.floorTheme} ».
Invent un coup du sort. effect ∈ gold|heal|damage|curse|bless|reveal
Format: {"title":"nom court","line":"1-2 phrases","effect":"gold","value":8,"dm_whisper":"murmure"}`;
    }

    if (kind === 'BARGAIN') {
      return `${base}
Le joueur agonise (PV bas) dans « ${state.floorTheme} ». Propose un pacte de miséricorde.
Format: {"title":"Pacte…","pitch":"offre claire","cost_gold":8,"heal_hp":22,"refuse_line":"phrase si refus","accept_line":"phrase si accepté","dm_whisper":"murmure"}`;
    }

    if (kind === 'DOOR_TAUNT') {
      return `${base}
Le joueur vient d'obtenir la clé de « ${state.floorTheme} ». Moque-toi / menace la sortie.
Format: {"line":"1 phrase sur la porte et la clé"}`;
    }

    return base;
  }

  // ---------- Fallback local (Maître Spectral) ----------

  function localFloor(floor) {
    const base = LOCAL_FLOOR_THEMES[(floor - 1) % LOCAL_FLOOR_THEMES.length];
    const omens = [
      { omen: 'Le premier trésor scellera ta chance.', omen_trigger: 'TREASURE', omen_reward_gold: 14 },
      { omen: 'Survivre à un piège paiera l’audace.', omen_trigger: 'TRAP', omen_reward_gold: 16 },
      { omen: 'Vaincre une bête apaisera les murs.', omen_trigger: 'MONSTER', omen_reward_gold: 15 },
      { omen: 'Boire la vie ici aura un prix… positif.', omen_trigger: 'HEAL', omen_reward_gold: 12 },
      { omen: 'La clé ouvrira plus que la porte.', omen_trigger: 'KEY', omen_reward_gold: 18 },
    ];
    const o = omens[(floor - 1) % omens.length];
    return {
      theme: `${base.theme} — Étage ${floor}`,
      emoji: base.emoji,
      mood: base.mood,
      threat: base.threat,
      ...o,
    };
  }

  function needsKey() {
    if (state.keySpawned || state.keys > 0) return false;
    // Clé déjà posée sur la carte (pas encore ramassée)
    if (state.cells.some((c) => c.type === 'KEY')) return false;
    return true;
  }

  /** Cases encore dans le brouillard, hors de la case (x,y) en cours. */
  function fogLeftExcluding(x, y) {
    return state.cells.filter((c) => !c.revealed && !(c.x === x && c.y === y)).length;
  }

  function makeKeyEvent() {
    return {
      type: 'KEY',
      title: 'Clé Ancienne',
      emoji: '🗝️',
      description: 'Une clé gravée repose ici — le donjon refuse de vous laisser sans issue.',
      dm_whisper: 'Même moi, j’ai des règles.',
      hp_change: 0,
      gold_change: 0,
      key_change: 1,
    };
  }

  /**
   * Garantit une KEY quand il ne reste plus assez de cases voilées
   * (évite softlock après Injonction / mauvaise RNG).
   */
  function guaranteeKeyEvent(event, x, y) {
    if (!needsKey()) return event;
    if (event?.type === 'KEY') return event;
    const left = fogLeftExcluding(x, y);
    // Dernière ou avant-dernière case explorable → force la clé
    if (left <= 1) {
      if (left === 0 && state.buffs) state.buffs.nextRoomBias = null;
      return makeKeyEvent();
    }
    return event;
  }

  /**
   * Si toute la grille est révélée sans clé (lanterne / dés),
   * plante une KEY récupérable sur une case éclairée.
   * @returns {object|null} événement KEY ou null
   */
  function ensureKeyReachable() {
    if (!needsKey()) return null;
    const fog = state.cells.filter((c) => !c.revealed);
    if (fog.length > 0) return null;

    const keyEvent = makeKeyEvent();
    const cell =
      state.cells.find(
        (c) =>
          c.revealed &&
          c.type !== 'START' &&
          c.type !== 'EXIT' &&
          (c.type === 'EMPTY' || c.emoji === '👁️')
      ) ||
      state.cells.find(
        (c) => c.x === state.playerX && c.y === state.playerY && c.type !== 'EXIT'
      ) ||
      state.cells.find((c) => c.revealed && c.type !== 'START' && c.type !== 'EXIT');

    if (cell) {
      cell.type = 'KEY';
      cell.emoji = keyEvent.emoji;
      cell.title = keyEvent.title;
      cell.description = keyEvent.description;
      cell.dm_whisper = keyEvent.dm_whisper;
      cell.revealed = true;
      cell.eventApplied = false;
    }
    return keyEvent;
  }

  function pickFallbackType(ctx = {}) {
    const x = ctx.x ?? state.playerX;
    const y = ctx.y ?? state.playerY;

    // Priorité absolue : ne pas softlock la clé
    if (needsKey() && fogLeftExcluding(x, y) <= 1) {
      if (state.buffs?.nextRoomBias) state.buffs.nextRoomBias = null;
      return 'KEY';
    }

    const bias = state.buffs?.nextRoomBias;
    // Injonction OK seulement s'il reste d'autres cases pour la clé ensuite
    if ((bias === 'TREASURE' || bias === 'HEAL') && fogLeftExcluding(x, y) > 1) {
      state.buffs.nextRoomBias = null;
      return bias;
    }
    if (bias === 'TREASURE' || bias === 'HEAL') {
      // Dernières cases : on ignore l'injonction pour laisser la clé
      state.buffs.nextRoomBias = null;
    }

    const weights = {
      MONSTER: 28 + state.floor * 4,
      TREASURE: 18,
      TRAP: 16 + state.floor * 2,
      HEAL: state.hp < 40 ? 22 : 12,
      KEY: needsKey() ? 24 : 2,
      EMPTY: 14,
    };
    if (needsKey()) {
      const left = fogLeftExcluding(x, y);
      if (left <= 3) weights.KEY += 40;
      if (left <= 2) weights.KEY += 50;
    }
    if (state.dmMood === 'cruel') {
      weights.MONSTER += 14;
      weights.TRAP += 10;
      weights.HEAL = Math.max(4, weights.HEAL - 8);
      weights.TREASURE = Math.max(8, weights.TREASURE - 4);
    } else if (state.dmMood === 'fascinated') {
      weights.TREASURE += 12;
      weights.HEAL += 10;
      weights.TRAP = Math.max(6, weights.TRAP - 6);
      weights.MONSTER = Math.max(12, weights.MONSTER - 6);
    } else if (state.dmMood === 'annoyed') {
      weights.TRAP += 8;
      weights.EMPTY += 6;
    }
    const entries = Object.entries(weights);
    const total = entries.reduce((s, [, w]) => s + w, 0);
    let r = Math.random() * total;
    for (const [type, w] of entries) {
      r -= w;
      if (r <= 0) return type;
    }
    return 'EMPTY';
  }

  const WHISPERS = {
    MONSTER: ['Je parie sur le monstre.', 'Saigne un peu… ça me divertit.', 'Tu aurais dû faire demi-tour.'],
    TREASURE: ['L\'or attire les idiots. Et toi.', 'Prends. Tu n\'en profiteras peut‑être pas.', 'Brillant… pour l\'instant.'],
    TRAP: ['Surprise.', 'Les dalles mentent toujours.', 'J\'avais prévenu. Ou pas.'],
    HEAL: ['La pitié du donjon. Rare.', 'Bois. Tu en auras besoin.', 'Un répit… trop court.'],
    KEY: ['La serrure t\'attend déjà.', 'Ne la perds pas. Je ris quand même.', 'Le chemin s\'ouvre… un peu.'],
    EMPTY: ['Le silence aussi tue.', 'Rien. C\'est presque pire.', 'Continue. J\'ai le temps.'],
  };

  function localRoom(ctx = {}) {
    const type = pickFallbackType(ctx);
    const pool = FALLBACK_POOL[type];
    const base = { ...pool[Math.floor(Math.random() * pool.length)] };
    const floorScale = 1 + (state.floor - 1) * 0.15;
    if (base.hp_change < 0) base.hp_change = Math.round(base.hp_change * floorScale);
    if (base.gold_change > 0) base.gold_change = Math.round(base.gold_change * floorScale);
    const whispers = WHISPERS[type] || WHISPERS.EMPTY;
    // Teinte le titre avec le thème d'étage
    const themeTag = state.floorTheme ? state.floorTheme.split('—')[0].trim() : '';
    return {
      type,
      title: themeTag && type !== 'KEY' ? `${base.title}` : base.title,
      emoji: base.emoji,
      description: base.description,
      dm_whisper: whispers[Math.floor(Math.random() * whispers.length)],
      hp_change: base.hp_change,
      gold_change: base.gold_change,
      key_change: base.key_change,
    };
  }

  function localNarration(ctx) {
    const lines = {
      fight: [
        `Le Maître ricane : « ${ctx.title} n'était qu'un hors-d'œuvre. »`,
        'Le sang tache les dalles. Le donjon applaudit en silence.',
        `Dans ${state.floorTheme || 'ces lieux'}, chaque victoire a un prix.`,
      ],
      flee: [
        'Fuir ? Sage… ou lâche. Le Maître note les deux.',
        'Tes talons claquent. Les ombres rient plus fort.',
      ],
      open: [
        'L\'or cliquette. Le Maître compte déjà ta tombe.',
        'Butin accepté. La dette arrivera plus tard.',
      ],
      accept: [
        'Le donjon enregistre ton choix.',
        `« Continue », murmure l'écho de ${state.floorTheme || 'la brume'}.`,
      ],
      key: [
        'La clé brûle dans ta paume. La porte s\'impatiente.',
        'Un battant lointain gémit… comme s\'il te reconnaissait.',
      ],
    };
    const pool = lines[ctx.action] || lines.accept;
    return { line: pool[Math.floor(Math.random() * pool.length)] };
  }

  function localHint(ctx) {
    const hasKey = state.keySpawned || state.keys > 0;
    if (!hasKey) {
      const hints = [
        'L\'Oracle murmure : la clé pulse là où la brume est plus dense… vers le nord-est.',
        'Cherche un éclat métallique loin de la sortie — le donjon aime se moquer.',
        'Les cases calmes cachent parfois le fer. Écoute le silence.',
      ];
      return { hint: hints[Math.floor(Math.random() * hints.length)] };
    }
    const hints = [
      'Tu as déjà la clé. La porte en (4,4) t\'attend — mais le chemin n\'est pas sûr.',
      'L\'Oracle : soigne-toi avant la course vers la sortie. Les ombres punissent la hâte.',
      `Sous « ${state.floorTheme} », la sortie est visible… la survie, non.`,
    ];
    return { hint: hints[Math.floor(Math.random() * hints.length)] };
  }

  function localEpitaph() {
    return {
      epitaph: `Ici repose un explorateur de « ${state.floorTheme || 'l\'inconnu'} », étage ${state.floor}, ${state.gold} pièces encore chaudes. Le Maître referme le livre.`,
    };
  }

  function localChallenge() {
    const pool = [
      { title: 'Marche forcée', brief: 'Explore 3 cases encore voilées.', goal: 'explore_3', reward_gold: 16, taunt: 'Bouge, statue.' },
      { title: 'Sang pour sang', brief: 'Gagne un combat (ne fuis pas).', goal: 'fight_1', reward_gold: 18, taunt: 'Montre les dents.' },
      { title: 'Orgueil', brief: 'Traverse 2 rencontres sans fuir.', goal: 'no_flee', reward_gold: 20, taunt: 'La fuite t’interdit.' },
    ];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function localFork() {
    return {
      title: 'Carrefour d’ombres',
      prompt: 'Une voix offre deux portes : l’une sent l’or, l’autre le fer chaud.',
      dm_whisper: 'Je connais déjà ton choix.',
      choice_a: { label: 'Porte dorée', effect: 'gold', value: 12, result: 'Des pièces tombent… trop facilement.' },
      choice_b: { label: 'Porte de fer', effect: 'damage', value: 14, result: 'La chaleur te mord la peau.' },
    };
  }

  function localFor(kind, ctx) {
    if (kind === 'FLOOR') return localFloor(ctx.floor || state.floor);
    if (kind === 'ROOM') return localRoom(ctx);
    if (kind === 'NARRATION') return localNarration(ctx);
    if (kind === 'HINT') return localHint(ctx);
    if (kind === 'EPITAPH') return localEpitaph();
    if (kind === 'OMEN') return localFloor(state.floor);
    if (kind === 'CHALLENGE') return localChallenge();
    if (kind === 'CHAT') {
      return {
        reply: `Dans « ${state.floorTheme} », ta question « ${String(ctx.question || '').slice(0, 60)} » m’amuse. Continue. Je regarde.`,
      };
    }
    if (kind === 'FORK') return localFork();
    if (kind === 'ALERT') {
      return { line: 'Tes PV s’effritent. Magnifique. Encore un pas…' };
    }
    if (kind === 'MOOD') {
      const lines = {
        fascinated: 'Tu m’intéresses. Continue — j’écoute.',
        neutral: 'Je note. Rien de plus.',
        annoyed: 'Tu m’ennuies. Fais mieux… ou saigne.',
        cruel: 'Je vais m’amuser. Toi, moins.',
      };
      return { mood: state.dmMood || 'neutral', line: lines[state.dmMood] || lines.neutral, score_delta: 0 };
    }
    if (kind === 'RIDDLE') {
      const theme = state.floorTheme || 'ce donjon';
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
    if (kind === 'VERDICT') {
      const titlePool = ['Marcheur de Brume', 'Dettes Dorées', 'Presque-héros', 'Ombre Persistante', 'Clé Vivante'];
      const title = titlePool[Math.floor(Math.random() * titlePool.length)];
      const bonus = Math.min(25, 8 + Math.floor(state.hp / 20) + Math.min(6, state.roomsExplored));
      return {
        title,
        verdict: `Étage ${state.floor} classé. Tu quittes « ${state.floorTheme} » sous le titre « ${title} ».`,
        bonus_gold: bonus,
      };
    }
    if (kind === 'WHISPER') {
      const pool = [
        `Dans « ${state.floorTheme || 'la brume'} », quelque chose compte tes pas.`,
        'Je pourrais éteindre ta lanterne. Pas encore.',
        'L’or que tu portes sent déjà la tombe.',
        memorySnapshot().includes('titres') && state.memory?.titles?.length
          ? `Je me souviens de « ${state.memory.titles[state.memory.titles.length - 1]} ».`
          : 'Le silence te regarde plus longtemps que moi.',
        'Continue. Les murs s’impatientent.',
      ];
      return { whisper: pool[Math.floor(Math.random() * pool.length)] };
    }
    if (kind === 'FATE') {
      const pool = [
        { title: 'Éclat chanceux', line: 'Les dés rient avec toi. Cette fois.', effect: 'gold', value: 10, dm_whisper: 'Ne t’y habitue pas.' },
        { title: 'Souffle tiède', line: 'Une brume douce referme une plaie.', effect: 'heal', value: 14, dm_whisper: 'De la pitié… rare.' },
        { title: 'Dent de la dalle', line: 'Les dés te mordent les doigts.', effect: 'damage', value: 12, dm_whisper: 'J’adore ce bruit.' },
        { title: 'Sceau amer', line: 'Un pacte invisible s’accroche à ton ombre.', effect: 'curse', value: 1, dm_whisper: 'Le prochain piège sourit.' },
        { title: 'Faveur brève', line: 'Je m’amuse. Tu m’intéresses… un instant.', effect: 'bless', value: 1, dm_whisper: 'Profites-en.' },
        { title: 'Œil ouvert', line: 'La brume se déchire autour de toi.', effect: 'reveal', value: 1, dm_whisper: 'Triche autorisée. Une fois.' },
      ];
      return pool[Math.floor(Math.random() * pool.length)];
    }
    if (kind === 'BARGAIN') {
      return {
        title: 'Pacte de miséricorde',
        pitch: 'Donne-moi un peu d’or. Je te rends un peu de sang.',
        cost_gold: Math.min(12, Math.max(6, state.gold)),
        heal_hp: 24,
        refuse_line: 'Refuse. Saigne donc avec dignité.',
        accept_line: 'Marché conclu. Ne me remercie pas.',
        dm_whisper: 'Je suis généreux… quand ça m’arrange.',
      };
    }
    if (kind === 'DOOR_TAUNT') {
      return {
        line: `La clé brûle. La porte de « ${state.floorTheme || 'l’étage'} » attend — et moi aussi.`,
      };
    }
    return {};
  }

  function normalizeRoom(raw, ctx = {}) {
    let type = CONFIG.TYPES.includes(raw.type) ? raw.type : 'EMPTY';
    const x = ctx.x ?? state.playerX;
    const y = ctx.y ?? state.playerY;
    const leftAfter = fogLeftExcluding(x, y);

    // Injonction : jamais sur les 2 dernières cases s'il manque encore la clé
    const bias = state.buffs?.nextRoomBias;
    const biasOk =
      (bias === 'TREASURE' || bias === 'HEAL') &&
      !(needsKey() && leftAfter <= 1);

    if (biasOk) {
      type = bias;
      state.buffs.nextRoomBias = null;
      if (type === 'TREASURE') {
        raw = {
          ...raw,
          type: 'TREASURE',
          title: raw.title || 'Butin Imposé',
          emoji: raw.emoji || '💎',
          gold_change: Math.max(15, Number(raw.gold_change) || 20),
          hp_change: 0,
          key_change: 0,
        };
      } else {
        raw = {
          ...raw,
          type: 'HEAL',
          title: raw.title || 'Repos Forcée',
          emoji: raw.emoji || '✨',
          hp_change: Math.max(15, Number(raw.hp_change) || 20),
          gold_change: 0,
          key_change: 0,
        };
      }
    } else if (bias === 'TREASURE' || bias === 'HEAL') {
      // Si on doit forcer la clé : garde l'injonction seulement s'il reste une case après
      if (needsKey() && leftAfter === 1) {
        /* conserve nextRoomBias pour la dernière case */
      } else {
        state.buffs.nextRoomBias = null;
      }
    }
    let keyChange = Number(raw.key_change) || 0;
    if (type === 'KEY') keyChange = Math.max(1, keyChange);

    if (state.keySpawned || state.keys > 0) {
      if (type === 'KEY') {
        return {
          type: 'TREASURE',
          title: raw.title || 'Butin Surprise',
          emoji: raw.emoji || '💎',
          description: 'Plus de clé ici… mais un trésor à la place.',
          dm_whisper: raw.dm_whisper || 'Le Maître recycle ses cadeaux.',
          hp_change: 0,
          gold_change: Math.abs(Number(raw.gold_change) || 15),
          key_change: 0,
        };
      }
      keyChange = 0;
    }

    return {
      type,
      title: clipText(raw.title, 56, 'Lieu Mystérieux'),
      emoji: clipGlyphs(raw.emoji, 4, '❓'),
      description: clipText(raw.description, 280, 'Quelque chose se passe…'),
      dm_whisper: clipText(raw.dm_whisper, 220, 'Le Maître observe en silence.'),
      hp_change: clamp(Number(raw.hp_change) || 0, -40, 40),
      gold_change: clamp(Number(raw.gold_change) || 0, -30, 50),
      key_change: keyChange > 0 ? 1 : 0,
    };
  }

  function normalize(kind, raw, ctx = {}) {
    if (kind === 'ROOM') return normalizeRoom(raw, ctx);
    if (kind === 'FLOOR' || kind === 'OMEN') {
      const triggers = ['TREASURE', 'TRAP', 'MONSTER', 'HEAL', 'KEY'];
      const trigger = triggers.includes(raw.omen_trigger) ? raw.omen_trigger : 'TREASURE';
      return {
        theme: clipText(raw.theme, 64, 'Donjon Sans Nom'),
        emoji: clipGlyphs(raw.emoji, 4, '🏰'),
        mood: clipText(raw.mood, 220, 'Le silence pèse.'),
        threat: clipText(raw.threat, 220, 'Quelque chose veille.'),
        omen: clipText(raw.omen, 220, 'Un présage trouble l’air.'),
        omen_trigger: trigger,
        omen_reward_gold: clamp(Number(raw.omen_reward_gold) || 12, 8, 30),
      };
    }
    if (kind === 'NARRATION' || kind === 'ALERT') {
      return { line: clipText(raw.line, 220, 'Le Maître hoche la tête.') };
    }
    if (kind === 'CHAT') {
      return { reply: clipText(raw.reply, 360, '…') };
    }
    if (kind === 'CHALLENGE') {
      const goals = ['explore_3', 'fight_1', 'no_flee'];
      return {
        title: clipText(raw.title, 56, 'Défi'),
        brief: clipText(raw.brief, 200, 'Survivez.'),
        goal: goals.includes(raw.goal) ? raw.goal : 'explore_3',
        reward_gold: clamp(Number(raw.reward_gold) || 15, 8, 40),
        taunt: clipText(raw.taunt, 160, 'Amuse-moi.'),
      };
    }
    if (kind === 'FORK') {
      const normChoice = (c, fallback) => ({
        label: clipText(c?.label, 40, fallback.label),
        effect: ['gold', 'heal', 'damage', 'curse'].includes(c?.effect) ? c.effect : fallback.effect,
        value: Number(c?.value) || fallback.value,
        result: clipText(c?.result, 180, fallback.result),
      });
      return {
        title: clipText(raw.title, 56, 'Carrefour'),
        prompt: clipText(raw.prompt, 240, 'Deux chemins.'),
        dm_whisper: clipText(raw.dm_whisper, 180, ''),
        choice_a: normChoice(raw.choice_a, { label: 'Gauche', effect: 'gold', value: 8, result: 'Un gain.' }),
        choice_b: normChoice(raw.choice_b, { label: 'Droite', effect: 'damage', value: 12, result: 'Une brûlure.' }),
      };
    }
    if (kind === 'HINT') {
      return { hint: clipText(raw.hint, 260, 'L\'Oracle reste muet… pour l\'instant.') };
    }
    if (kind === 'EPITAPH') {
      return { epitaph: clipText(raw.epitaph, 320, 'Le donjon n\'oublie personne.') };
    }
    if (kind === 'MOOD') {
      const moods = ['fascinated', 'neutral', 'annoyed', 'cruel'];
      return {
        mood: moods.includes(raw.mood) ? raw.mood : state.dmMood || 'neutral',
        line: clipText(raw.line, 200, '…'),
        score_delta: clamp(Number(raw.score_delta) || 0, -1, 1),
      };
    }
    if (kind === 'RIDDLE') {
      let choices = Array.isArray(raw.choices) ? raw.choices.map((c) => clipText(c, 56, '…')) : [];
      while (choices.length < 3) choices.push(`Choix ${choices.length + 1}`);
      choices = choices.slice(0, 3);
      let correct = Number(raw.correct);
      if (!Number.isInteger(correct) || correct < 0 || correct > 2) correct = 0;
      return {
        riddle: clipText(raw.riddle, 280, 'Qui ose ?'),
        choices,
        correct,
        reward_gold: clamp(Number(raw.reward_gold) || 10, 5, 25),
        reward_hp: clamp(Number(raw.reward_hp) || 0, 0, 20),
        success: clipText(raw.success, 200, 'Juste.'),
        fail: clipText(raw.fail, 200, 'Faux.'),
      };
    }
    if (kind === 'VERDICT') {
      return {
        title: clipText(raw.title, 56, 'Survivant'),
        verdict: clipText(raw.verdict, 320, 'L\'étage se referme.'),
        bonus_gold: clamp(Number(raw.bonus_gold) || 10, 5, 25),
      };
    }
    if (kind === 'WHISPER') {
      return { whisper: clipText(raw.whisper, 160, '…') };
    }
    if (kind === 'FATE') {
      const effects = ['gold', 'heal', 'damage', 'curse', 'bless', 'reveal'];
      return {
        title: clipText(raw.title, 56, 'Destin'),
        line: clipText(raw.line, 240, 'Les dés tournent.'),
        effect: effects.includes(raw.effect) ? raw.effect : 'gold',
        value: clamp(Math.abs(Number(raw.value) || 8), 1, 30),
        dm_whisper: clipText(raw.dm_whisper, 160, ''),
      };
    }
    if (kind === 'BARGAIN') {
      return {
        title: clipText(raw.title, 56, 'Pacte de miséricorde'),
        pitch: clipText(raw.pitch, 220, 'Or contre sang.'),
        cost_gold: clamp(Number(raw.cost_gold) || 8, 4, 20),
        heal_hp: clamp(Number(raw.heal_hp) || 22, 12, 40),
        refuse_line: clipText(raw.refuse_line, 180, 'Refuse donc.'),
        accept_line: clipText(raw.accept_line, 180, 'Marché conclu.'),
        dm_whisper: clipText(raw.dm_whisper, 160, ''),
      };
    }
    if (kind === 'DOOR_TAUNT') {
      return { line: clipText(raw.line, 220, 'La porte t’attend.') };
    }
    return raw;
  }

  // ---------- Réseau ----------

  async function requestModel(model, prompt, apiKey) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const body = {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.95,
        maxOutputTokens: 768,
        responseMimeType: 'application/json',
      },
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CONFIG.API_TIMEOUT_MS);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: authHeaders(apiKey),
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
          const errBody = await res.json();
          detail = errBody?.error?.message || detail;
        } catch { /* ignore */ }
        const err = new Error(detail);
        err.status = res.status;
        throw err;
      }

      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('Réponse vide');
      return parseModelJson(text);
    } finally {
      clearTimeout(timer);
    }
  }

  async function pickCandidates(apiKey) {
    if (workingModel) return [workingModel];

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), CONFIG.API_TIMEOUT_MS);
      const res = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models',
        { headers: authHeaders(apiKey), signal: controller.signal }
      );
      clearTimeout(timer);
      if (!res.ok) throw new Error(`ListModels HTTP ${res.status}`);

      const data = await res.json();
      const fromApi = (data.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter((name) =>
          /gemini/i.test(name) &&
          /flash/i.test(name) &&
          !/tts|live|image|embedding|preview/i.test(name)
        );

      fromApi.sort((a, b) => {
        const rank = (n) => {
          if (/3\.6/.test(n)) return 0;
          if (/3\.5.*lite/.test(n)) return 1;
          if (/3\.5/.test(n)) return 2;
          if (/lite/.test(n)) return 3;
          return 4;
        };
        return rank(a) - rank(b) || a.length - b.length;
      });

      if (fromApi.length) return fromApi.slice(0, CONFIG.MAX_MODEL_ATTEMPTS);
    } catch { /* ignore */ }

    return CONFIG.GEMINI_MODELS.slice(0, CONFIG.MAX_MODEL_ATTEMPTS);
  }

  function classifyError(err) {
    if (err?.name === 'AbortError') return 'timeout';
    const msg = String(err?.message || '');
    if (/401|403|UNAUTHENTICATED|ACCESS_TOKEN/i.test(msg)) return 'clé API refusée';
    if (/404|not found|not supported/i.test(msg)) return 'modèle indisponible';
    return 'API indisponible';
  }

  /**
   * Point d'entrée unique du Maître.
   * @returns {{ data, source, online }}
   */
  async function askDM(kind, ctx = {}) {
    const key = state.apiKey.trim();
    const offline = (reason) => {
      state.dmOnline = false;
      return {
        data: normalize(kind, localFor(kind, ctx), ctx),
        source: `👻 Maître Spectral (${reason})`,
        online: false,
      };
    };

    if (!key) return offline('pas de clé');
    if (apiDisabled) return offline(apiDisableReason || 'API coupée');

    const prompt = promptFor(kind, ctx);
    const candidates = await pickCandidates(key);
    let lastError = null;

    for (const model of candidates) {
      try {
        const raw = await requestModel(model, prompt, key);
        workingModel = model;
        state.dmOnline = true;
        return {
          data: normalize(kind, raw, ctx),
          source: `✨ Gemini · ${model}`,
          online: true,
        };
      } catch (err) {
        lastError = err;
        if (err.status === 401 || err.status === 403) break;
      }
    }

    const reason = classifyError(lastError);
    disableApi(reason);
    return offline(reason);
  }

  /** Compat : génération de pièce (utilisé par game.js). */
  async function fetchGeminiEvent(x, y) {
    const { data, source, online } = await askDM('ROOM', { x, y });
    const event = guaranteeKeyEvent(data, x, y);
    return { event, source, online };
  }

  Game.api = {
    askDM,
    fetchGeminiEvent,
    ensureKeyReachable,
    guaranteeKeyEvent,
    isOnline: () => state.dmOnline && !apiDisabled,
    resetCircuitBreaker() {
      apiDisabled = false;
      apiDisableReason = '';
      workingModel = null;
    },
  };
})();
