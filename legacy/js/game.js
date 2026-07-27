/**
 * Logique de jeu + orchestration du Maître du Donjon (IA).
 *
 * Moments IA :
 *  - intro d'étage, présage, humeur, mémoire
 *  - pièces biaisées, forks, défis, énigmes, alertes
 *  - verdict à la sortie, murmures ambiants
 *  - Oracle, chat, épitaphe
 *
 * Dépend de : constants.js, state.js, api.js, render.js (+ drama.js au runtime)
 * Expose : window.Game.logic.*
 */
(function () {
  'use strict';

  const { GRID_SIZE, STORAGE_KEY, ORACLE_COST } = Game.CONFIG;
  const state = Game.state;
  const els = Game.els;
  const { clamp, isAdjacent, cellAt } = Game.utils;
  const {
    renderGrid,
    setBusy,
    updateStatsUI,
    showEvent,
    clearActions,
    addAction,
    updateDmStatus,
    setFloorThemeUI,
    clearChronicle,
    appendChronicle,
    updateOracleButton,
  } = Game.render;
  const { askDM, fetchGeminiEvent } = Game.api;

  function syncApiKey() {
    state.apiKey = els.apiKeyHeader.value.trim() || state.apiKey;
    if (state.apiKey) {
      localStorage.setItem(STORAGE_KEY, state.apiKey);
      els.apiKeyInput.value = state.apiKey;
    }
  }

  function initFloor() {
    state.playerX = 0;
    state.playerY = 0;
    state.keys = 0;
    state.keySpawned = false;
    state.pendingEvent = null;
    state.gameOver = false;
    state.busy = false;
    state.oracleUsedThisFloor = false;
    state.riddleUsedThisFloor = false;
    state.bargainUsedThisFloor = false;
    state.doorTauntDone = false;
    state.roomsExplored = 0;
    state.exploreStreak = 0;
    state.omen = null;
    state.challenge = null;
    state.cells = [];
    if (Game.drama) Game.drama.stopWhispers();

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const isStart = x === 0 && y === 0;
        const isExit = x === GRID_SIZE - 1 && y === GRID_SIZE - 1;
        state.cells.push({
          x,
          y,
          revealed: isStart || isExit,
          type: isStart ? 'START' : isExit ? 'EXIT' : null,
          emoji: isStart ? '🧙‍♂️' : isExit ? '🚪' : null,
          title: isStart ? 'Vous' : isExit ? 'Porte de Sortie' : null,
          description: isStart
            ? 'Votre point de départ.'
            : isExit
              ? 'Verrouillée. Il vous faut une clé.'
              : null,
          dm_whisper: '',
          eventApplied: isStart || isExit,
        });
      }
    }
  }

  /** Appelle le Maître pour inventer le thème de l'étage courant. */
  async function beginFloorNarrative() {
    syncApiKey();
    setBusy(true, 'Le Maître invente l\'étage…');
    clearChronicle();

    const { data, source, online } = await askDM('FLOOR', { floor: state.floor });
    state.floorTheme = data.theme;
    state.floorEmoji = data.emoji;
    state.floorMood = data.mood;
    state.floorThreat = data.threat;

    setFloorThemeUI(data.theme, data.emoji, data.mood);
    updateDmStatus(online, online
      ? 'Gemini actif — invention en direct'
      : source.replace(/^⚙️\s*/, '').replace(/^👻\s*/, ''));

    appendChronicle(`${data.emoji} Bienvenue dans « ${data.theme} ».`, 'floor');
    appendChronicle(data.mood, 'floor');
    appendChronicle(`⚠ ${data.threat}`, 'threat');

    state.omen = {
      text: data.omen || 'Un présage trouble l\'air.',
      trigger: data.omen_trigger || 'TREASURE',
      reward: data.omen_reward_gold || 12,
      done: false,
    };
    appendChronicle(`🔮 Présage : ${state.omen.text}`, 'oracle');

    showEvent(
      data.emoji,
      data.theme,
      `${data.mood} ${data.threat}`,
      source,
      'Je suis le Maître. Chaque case… c\'est moi.'
    );

    if (Game.drama) {
      Game.drama.rememberTheme(data.theme);
      Game.drama.echoPastFloor();
      Game.drama.updateOmenUI();
      Game.drama.updateChallengeUI();
      Game.drama.updateMoodUI();
      Game.drama.updateLegendUI();
      await Game.drama.typewrite(els.eventDesc, `${data.mood} ${data.threat}`, 12);
      Game.drama.startWhispers();
    }

    setBusy(false);
    clearActions();
    updateOracleButton();
    renderGrid();
  }

  function applyChanges(event, { fleeMultiplier = 1, isFight = false } = {}) {
    let hpChange = Math.round((event.hp_change || 0) * fleeMultiplier);
    let goldChange = event.gold_change || 0;
    const keyChange = event.key_change || 0;

    // Boutique : pacte doré
    if (event.type === 'TREASURE' && state.buffs.nextTreasureDouble && goldChange > 0) {
      goldChange *= 2;
      state.buffs.nextTreasureDouble = false;
      appendChronicle('📜 Pacte : or du trésor doublé !');
    }
    if (event.type === 'TRAP' && state.buffs.nextTrapAmp && hpChange < 0) {
      hpChange = Math.round(hpChange * 1.75);
      state.buffs.nextTrapAmp = false;
      appendChronicle('📜 Pacte : le piège frappe plus fort…');
    }
    // Humeur cruelle : les pièges mordent plus fort
    if (event.type === 'TRAP' && state.dmMood === 'cruel' && hpChange < 0) {
      hpChange = Math.round(hpChange * 1.2);
      appendChronicle('😈 Humeur cruelle : le piège s\'acharne.');
    }

    // Boutique : lame trempée (combat)
    if (isFight && hpChange < 0 && state.buffs.nextFightHalf) {
      hpChange = Math.round(hpChange * 0.5);
      state.buffs.nextFightHalf = false;
      appendChronicle('🗡️ Lame trempée : dégâts amortis.');
    }

    if (hpChange < 0 && state.armor > 0) {
      const reduced = Math.min(state.armor * 2, Math.abs(hpChange));
      hpChange += reduced;
      if (hpChange > 0) hpChange = 0;
    }

    if (hpChange < 0 && fleeMultiplier === 1) {
      hpChange -= Math.floor((state.floor - 1) * 3);
    }

    state.hp = clamp(state.hp + hpChange, 0, state.maxHp);
    state.gold = Math.max(0, state.gold + goldChange);
    if (keyChange > 0) {
      state.keys += keyChange;
      state.keySpawned = true;
    }

    if (event.type === 'TREASURE' && Math.random() < 0.25) {
      state.armor += 1;
      Game.render.flashStat(els.armorStat, 'heal');
      appendChronicle('🛡️ Une pièce d\'armure s\'accroche à vous.');
    }

    updateStatsUI(hpChange, goldChange);
    if (Game.shop) Game.shop.refreshBuffBar();

    if (state.hp <= 0) {
      triggerGameOver();
    }

    return { hpChange, goldChange, keyChange };
  }

  async function triggerGameOver() {
    state.gameOver = true;
    clearActions();
    updateOracleButton();
    if (Game.drama) Game.drama.stopWhispers();

    setBusy(true, 'Le Maître écrit votre épitaphe…');
    const { data, source } = await askDM('EPITAPH', {});
    setBusy(false);

    showEvent('💀', 'Tombeau', data.epitaph, source);
    appendChronicle(`💀 ${data.epitaph}`, 'threat');
    els.gameoverMsg.textContent = data.epitaph;
    els.gameoverScreen.classList.add('is-open');
  }

  async function tryExit() {
    if (state.keys < 1) {
      showEvent(
        '🚪',
        'Porte Verrouillée',
        'Il vous faut une 🗝️ clé pour ouvrir la sortie.',
        '',
        'Sans clé, tu n\'es qu\'un touriste perdu.'
      );
      appendChronicle('🚪 La porte refuse. Le Maître s\'ennuie.');
      clearActions();
      addAction('Continuer', 'btn-ghost px-4 py-2 text-sm', () => {
        clearActions();
        showEvent('🧙‍♂️', 'Exploration', 'Cherchez encore une clé dans le brouillard…');
        updateOracleButton();
      });
      return;
    }

    if (Game.drama) Game.drama.stopWhispers();
    appendChronicle(`🚪 Étage ${state.floor} vaincu — « ${state.floorTheme} ».`, 'floor');

    if (Game.drama) {
      await Game.drama.deliverVerdict();
    } else {
      showEvent(
        '🚪',
        'Sortie Ouverte !',
        `La clé tourne. « ${state.floorTheme} » est vaincu !`,
        '',
        'Un étage de plus… je peux encore empirer les choses.'
      );
    }

    clearActions();
    addAction('Étage suivant →', 'btn-primary px-4 py-2 text-sm font-display', async () => {
      state.floor += 1;
      state.hp = clamp(state.hp + 20, 0, state.maxHp);
      state.armor = Math.min(state.armor + 1, 10);
      initFloor();
      updateStatsUI(20, 0);
      renderGrid();
      clearActions();
      await beginFloorNarrative();
    });
  }

  async function narrateAfter(action, event, outcome) {
    // Narration légère : ne bloque pas si pending déjà réglé
    const { data, online } = await askDM('NARRATION', {
      action,
      title: event.title,
      type: event.type,
      outcome,
    });
    appendChronicle(`🎭 ${data.line}`);
    updateDmStatus(online);
  }

  async function resolvePending(choice) {
    const event = state.pendingEvent;
    if (!event || event._fork || event._riddle || event._bargain) return;

    let action = choice;
    let outcome = 'ok';

    if (choice === 'flee') {
      if (state.buffs.nextFleeFree) {
        state.buffs.nextFleeFree = false;
        if (Game.shop) Game.shop.refreshBuffBar();
        if (!state.gameOver) {
          showEvent('💨', 'Fuite parfaite', 'La poudre de fuite efface toute trace — aucun dégât.', '', event.dm_whisper);
          outcome = 'fuite sans dégâts';
          appendChronicle('💨 Poudre de fuite consommée.');
        }
      } else {
        applyChanges(event, { fleeMultiplier: 0.4 });
        if (!state.gameOver) {
          showEvent('💨', 'Fuite', 'Vous reculez en désordre… quelques égratignures.', '', event.dm_whisper);
          outcome = 'fuite avec blessures';
        }
      }
      if (Game.drama) {
        Game.drama.onFleeResolved();
        Game.drama.rememberDeed(`Fuite face à ${event.title}`);
      }
    } else if (choice === 'fight') {
      applyChanges(event, { isFight: true });
      if (!state.gameOver) {
        showEvent(event.emoji, 'Combat !', `${event.description} Vous tenez bon.`, '', event.dm_whisper);
        outcome = 'victoire au prix du sang';
        if (Game.drama) {
          Game.drama.checkOmen(event.type);
          Game.drama.onFightResolved();
          Game.drama.rememberDeed(`Combat gagné : ${event.title}`);
        }
      }
    } else if (choice === 'open' || choice === 'accept') {
      const deltas = applyChanges(event);
      if (event.type === 'KEY') action = 'key';
      if (!state.gameOver) {
        showEvent(event.emoji, event.title, event.description, '', event.dm_whisper);
        outcome = deltas.keyChange
          ? 'clé obtenue'
          : deltas.goldChange
            ? `or ${deltas.goldChange > 0 ? '+' : ''}${deltas.goldChange}`
            : 'résolu';
        if (Game.drama) {
          Game.drama.checkOmen(event.type);
          Game.drama.rememberDeed(`${event.type} : ${event.title}`);
          if (event.type === 'KEY') Game.drama.doorTaunt();
        }
      }
    }

    state.pendingEvent = null;
    clearActions();
    updateOracleButton();

    if (!state.gameOver) {
      renderGrid();
      if (Game.drama) {
        await Game.drama.updateMoodAfter(action, event.type, outcome);
        await Game.drama.lowHpDrama();
        const bargained = await Game.drama.maybeBargain();
        if (bargained) {
          narrateAfter(action, event, outcome);
          return;
        }
      }
      narrateAfter(action, event, outcome);
      if (Game.drama && choice !== 'flee') {
        const forked = await Game.drama.maybeFork();
        if (!forked) await Game.drama.maybeOfferRiddle();
      }
    }
  }

  function presentEvent(event, source) {
    const cell = cellAt(state.playerX, state.playerY);
    if (cell && cell.type !== 'EXIT' && cell.type !== 'START') {
      cell.type = event.type;
      cell.emoji = event.emoji;
      cell.title = event.title;
      cell.description = event.description;
      cell.dm_whisper = event.dm_whisper || '';
      cell.eventApplied = true;
    }

    showEvent(event.emoji, event.title, event.description, source, event.dm_whisper);
    appendChronicle(`${event.emoji} ${event.title} — ${event.description}`);
    if (event.dm_whisper) appendChronicle(`« ${event.dm_whisper} »`);

    clearActions();
    state.pendingEvent = event;
    updateOracleButton();

    if (event.type === 'MONSTER') {
      addAction('Combattre', 'btn-fight px-4 py-2 text-sm', () => resolvePending('fight'));
      addAction('Fuir', 'btn-ghost px-4 py-2 text-sm', () => resolvePending('flee'));
    } else if (event.type === 'TREASURE') {
      addAction('Ouvrir', 'btn-loot px-4 py-2 text-sm', () => resolvePending('open'));
    } else if (event.type === 'KEY') {
      addAction('Prendre la clé', 'btn-key px-4 py-2 text-sm', () => resolvePending('accept'));
    } else if (event.type === 'HEAL' || event.type === 'TRAP' || event.type === 'EMPTY') {
      addAction('Continuer', 'btn-continue px-4 py-2 text-sm', () => resolvePending('accept'));
    } else {
      resolvePending('accept');
    }

    renderGrid();
  }

  function handleCellActivate(x, y) {
    if (state.busy || state.gameOver || state.pendingEvent) return;
    const cell = cellAt(x, y);
    if (!cell) return;

    const isPlayer = state.playerX === x && state.playerY === y;
    if (isPlayer && cell.type === 'EXIT') {
      tryExit();
      return;
    }
    if (!isAdjacent(state.playerX, state.playerY, x, y) || isPlayer) return;

    if (cell.revealed) {
      moveToRevealed(x, y);
    } else {
      onCellClick(x, y);
    }
  }

  function moveToRevealed(x, y) {
    const cell = cellAt(x, y);
    if (!cell || !cell.revealed) return;

    state.exploreStreak = 0;
    state.playerX = x;
    state.playerY = y;
    renderGrid();
    updateOracleButton();

    if (cell.type === 'EXIT') {
      tryExit();
      return;
    }

    // Clé (ou événement) planté après lanterne / dés — pas encore résolu
    if (!cell.eventApplied && cell.type && cell.type !== 'START') {
      presentEvent(
        {
          type: cell.type,
          title: cell.title || 'Découverte',
          emoji: cell.emoji || '🗝️',
          description: cell.description || 'Quelque chose vous attendait.',
          dm_whisper: cell.dm_whisper || '',
          hp_change: 0,
          gold_change: 0,
          key_change: cell.type === 'KEY' ? 1 : 0,
        },
        cell.type === 'KEY' ? '🗝️ Clé trouvée' : ''
      );
      return;
    }

    showEvent(
      cell.emoji || '🌫️',
      cell.title || 'Case connue',
      cell.description || 'Vous revisitez cet endroit.',
      '',
      cell.dm_whisper || 'Tu reviens ? Sentimentale…'
    );
    clearActions();
  }

  async function onCellClick(x, y) {
    const cell = cellAt(x, y);
    if (!cell || cell.revealed) return;

    syncApiKey();
    setBusy(true, 'Le Maître invente la pièce…');

    let { event, source, online } = await fetchGeminiEvent(x, y);

    // Boutique : charme de relance (une fois)
    if (state.buffs.rerollNextRoom) {
      state.buffs.rerollNextRoom = false;
      appendChronicle('🎲 Charme de relance : nouvelle tirage…');
      const second = await fetchGeminiEvent(x, y);
      event = second.event;
      source = second.source;
      online = second.online;
      if (Game.shop) Game.shop.refreshBuffBar();
    }

    updateDmStatus(online);

    cell.revealed = true;
    state.playerX = x;
    state.playerY = y;
    state.roomsExplored += 1;
    state.exploreStreak += 1;

    setBusy(false);
    await new Promise((r) => setTimeout(r, 280));

    if (state.gameOver) return;
    if (Game.drama) {
      Game.drama.onExploreProgress();
      Game.drama.streakComment(state.exploreStreak);
    }
    presentEvent(event, source);
    if (Game.drama && event.description) {
      Game.drama.typewrite(els.eventDesc, event.description, 14);
    }
  }

  /** Oracle : indice IA payant (1× par étage). */
  async function consultOracle() {
    if (
      state.busy ||
      state.gameOver ||
      state.pendingEvent ||
      state.oracleUsedThisFloor ||
      state.gold < ORACLE_COST
    ) {
      return;
    }

    state.gold -= ORACLE_COST;
    state.oracleUsedThisFloor = true;
    updateStatsUI(0, -ORACLE_COST);

    syncApiKey();
    setBusy(true, 'L\'Oracle murmure…');

    const revealedSummary = state.cells
      .filter((c) => c.revealed)
      .map((c) => `(${c.x},${c.y}):${c.type || '?'}`)
      .join(', ');

    const { data, source, online } = await askDM('HINT', { revealedSummary });
    setBusy(false);
    updateDmStatus(online);

    showEvent('🔮', 'Oracle', data.hint, source, 'L\'indice a un prix. Toujours.');
    appendChronicle(`🔮 ${data.hint}`, 'oracle');
    clearActions();
    updateOracleButton();
  }

  Game.logic = {
    initFloor,
    beginFloorNarrative,
    handleCellActivate,
    consultOracle,
    presentEvent,
    triggerGameOverPublic: triggerGameOver,
  };
})();
