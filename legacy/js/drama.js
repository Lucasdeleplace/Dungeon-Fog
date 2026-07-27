/**
 * Dynamisme IA : présages, défis, chat, forks, humeur, énigmes,
 * verdicts, murmures ambiants, mémoire, typewriter, streaks.
 *
 * Dépend de : constants.js, state.js, api.js, render.js
 * Expose : window.Game.drama.*
 */
(function () {
  'use strict';

  const state = Game.state;
  const els = Game.els;
  const { RIDDLE_COST, FATE_COST, WHISPER_MIN_MS, WHISPER_MAX_MS } = Game.CONFIG;
  const MOOD_LEVELS = Game.MOOD_LEVELS;

  let typeTimer = null;
  let typeEl = null;
  let typeFull = '';
  let whisperTimer = null;
  let whisperBusy = false;

  function flushTypewrite() {
    if (typeTimer) {
      clearInterval(typeTimer);
      typeTimer = null;
    }
    if (typeEl && typeFull) typeEl.textContent = typeFull;
    typeEl = null;
    typeFull = '';
  }

  function typewrite(el, text, speed = 16) {
    if (!el) return Promise.resolve();
    // Termine le texte précédent d’un coup (évite les phrases coupées)
    flushTypewrite();
    const full = String(text || '');
    typeEl = el;
    typeFull = full;
    el.textContent = '';
    if (!full) {
      typeEl = null;
      typeFull = '';
      return Promise.resolve();
    }
    // Découpe par code points (emoji / accents) plutôt que par char UTF-16
    const chars = Array.from(full);
    return new Promise((resolve) => {
      let i = 0;
      typeTimer = setInterval(() => {
        el.textContent += chars[i];
        i += 1;
        if (i >= chars.length) {
          clearInterval(typeTimer);
          typeTimer = null;
          typeEl = null;
          typeFull = '';
          resolve();
        }
      }, speed);
    });
  }

  function moodFromScore(score) {
    const s = Game.utils.clamp(score, -2, 2);
    const hit = MOOD_LEVELS.find((m) => s >= m.min && s <= m.max);
    return hit || MOOD_LEVELS[2];
  }

  function syncMoodFromScore() {
    const level = moodFromScore(state.dmMoodScore);
    state.dmMood = level.id;
    return level;
  }

  function updateMoodUI() {
    if (!els.dmMoodChip) return;
    const level = moodFromScore(state.dmMoodScore);
    state.dmMood = level.id;
    els.dmMoodChip.className = `dm-mood-chip mood-${level.id}`;
    els.dmMoodChip.innerHTML = `<span>${level.emoji}</span> <b>${level.label}</b>`;
    els.dmMoodChip.title = state.dmMoodLine || 'Humeur du Maître';
  }

  function rememberDeed(deed) {
    if (!state.memory) state.memory = { themes: [], titles: [], lastDeed: '' };
    state.memory.lastDeed = String(deed || '').slice(0, 120);
  }

  function rememberTheme(theme) {
    if (!state.memory) state.memory = { themes: [], titles: [], lastDeed: '' };
    if (!theme) return;
    state.memory.themes.push(theme);
    if (state.memory.themes.length > 5) state.memory.themes.shift();
  }

  function rememberTitle(title) {
    if (!state.memory) state.memory = { themes: [], titles: [], lastDeed: '' };
    if (!title) return;
    state.memory.titles.push(title);
    if (state.memory.titles.length > 5) state.memory.titles.shift();
    state.legendTitle = title;
    updateLegendUI();
  }

  function updateLegendUI() {
    if (!els.legendChip) return;
    const t = state.legendTitle || state.memory?.titles?.slice(-1)[0];
    if (!t) {
      els.legendChip.classList.add('is-hidden');
      return;
    }
    els.legendChip.classList.remove('is-hidden');
    els.legendChip.innerHTML = `<span class="legend-label">Légende</span> <span class="legend-text">${t}</span>`;
  }

  function echoPastFloor() {
    const themes = state.memory?.themes || [];
    if (themes.length < 2) return;
    const prev = themes[themes.length - 2];
    if (!prev || prev === state.floorTheme) return;
    Game.render.appendChronicle(`🪞 Écho : les murs se souviennent de « ${prev} ».`, 'floor');
  }

  /** Ajuste l'humeur localement, puis commente via IA si le palier change. */
  async function updateMoodAfter(action, eventType, outcome) {
    const prev = state.dmMood;
    let delta = 0;
    if (action === 'fight') delta = 1;
    else if (action === 'flee') delta = -1;
    else if (eventType === 'TREASURE' || eventType === 'KEY') delta = 1;
    else if (eventType === 'TRAP') delta = -1;
    else if (eventType === 'HEAL') delta = 0;

    state.dmMoodScore = Game.utils.clamp((state.dmMoodScore || 0) + delta, -2, 2);
    syncMoodFromScore();
    updateMoodUI();

    if (state.dmMood === prev && Math.random() > 0.35) return;

    try {
      const { data, online } = await Game.api.askDM('MOOD', {
        action,
        type: eventType,
        outcome,
      });
      Game.render.updateDmStatus(online);
      if (data.score_delta) {
        state.dmMoodScore = Game.utils.clamp(state.dmMoodScore + data.score_delta, -2, 2);
        syncMoodFromScore();
      }
      // Si l'IA propose une humeur explicite et cohérente, on l'écoute légèrement
      if (data.mood && data.mood !== state.dmMood && Math.random() < 0.4) {
        const map = { cruel: -2, annoyed: -1, neutral: 0, fascinated: 1 };
        if (map[data.mood] !== undefined) state.dmMoodScore = map[data.mood];
        syncMoodFromScore();
      }
      state.dmMoodLine = data.line || '';
      updateMoodUI();
      if (data.line) Game.render.appendChronicle(`🎭 ${data.line}`);
    } catch {
      /* ignore */
    }
  }

  function updateOmenUI() {
    if (!els.omenBanner) return;
    if (!state.omen || state.omen.done) {
      els.omenBanner.classList.add('is-hidden');
      return;
    }
    els.omenBanner.classList.remove('is-hidden');
    els.omenBanner.innerHTML = `
      <span class="omen-label">Présage</span>
      <span class="omen-text">${state.omen.text}</span>
    `;
  }

  function updateChallengeUI() {
    if (!els.challengeBanner) return;
    const c = state.challenge;
    if (!c || c.done || c.failed) {
      els.challengeBanner.classList.add('is-hidden');
      return;
    }
    els.challengeBanner.classList.remove('is-hidden');
    const progress =
      c.goal === 'explore_3'
        ? `${Math.min(c.progress, 3)}/3 cases`
        : c.goal === 'fight_1'
          ? c.progress >= 1
            ? '1/1 combat'
            : '0/1 combat'
          : c.goal === 'no_flee'
            ? `Sans fuir (${c.progress} action${c.progress > 1 ? 's' : ''})`
            : '';
    els.challengeBanner.innerHTML = `
      <span class="challenge-label">Défi</span>
      <span class="challenge-text">${c.title} — ${progress}</span>
      <span class="challenge-reward">+${c.reward_gold}◇</span>
    `;
  }

  async function rollOmen() {
    const { data, online } = await Game.api.askDM('OMEN', {});
    state.omen = {
      text: data.omen,
      trigger: data.omen_trigger || 'TREASURE',
      reward: data.omen_reward_gold || 12,
      done: false,
    };
    Game.render.updateDmStatus(online);
    Game.render.appendChronicle(`🔮 Présage : ${state.omen.text}`, 'oracle');
    updateOmenUI();
  }

  function checkOmen(eventType) {
    const o = state.omen;
    if (!o || o.done) return;
    if (eventType !== o.trigger) return;
    o.done = true;
    state.gold += o.reward;
    Game.render.updateStatsUI(0, o.reward);
    Game.render.appendChronicle(`✨ Présage accompli ! +${o.reward}◇`, 'floor');
    Game.render.showEvent(
      '✨',
      'Présage accompli',
      `Le Maître ricane : « Tu as suivi le fil… +${o.reward} or. »`,
      '',
      o.text
    );
    rememberDeed(`Présage ${o.trigger} accompli`);
    updateOmenUI();
  }

  async function requestChallenge() {
    if (state.busy || state.gameOver || state.pendingEvent) return;
    if (state.challenge && !state.challenge.done && !state.challenge.failed) {
      Game.render.showEvent('⚔️', 'Défi en cours', state.challenge.brief);
      return;
    }
    Game.render.setBusy(true, 'Le Maître forge un défi…');
    const { data, source, online } = await Game.api.askDM('CHALLENGE', {});
    Game.render.setBusy(false);
    Game.render.updateDmStatus(online);

    const goals = ['explore_3', 'fight_1', 'no_flee'];
    const goal = goals.includes(data.goal) ? data.goal : 'explore_3';

    state.challenge = {
      title: data.title || 'Défi du Maître',
      brief: data.brief || 'Survivez avec style.',
      goal,
      reward_gold: Math.max(8, Number(data.reward_gold) || 15),
      taunt: data.taunt || 'Amuse-moi.',
      progress: 0,
      done: false,
      failed: false,
    };

    Game.render.showEvent(
      '⚔️',
      state.challenge.title,
      `${state.challenge.brief} Récompense : ${state.challenge.reward_gold}◇`,
      source,
      state.challenge.taunt
    );
    Game.render.appendChronicle(`⚔️ Défi : ${state.challenge.title} — ${state.challenge.brief}`, 'threat');
    Game.render.clearActions();
    updateChallengeUI();
  }

  function onExploreProgress() {
    const c = state.challenge;
    if (!c || c.done || c.failed) return;
    if (c.goal === 'explore_3') {
      c.progress += 1;
      updateChallengeUI();
      if (c.progress >= 3) completeChallenge();
    }
  }

  function onFightResolved() {
    const c = state.challenge;
    if (!c || c.done || c.failed) return;
    if (c.goal === 'fight_1') {
      c.progress = 1;
      updateChallengeUI();
      completeChallenge();
    } else if (c.goal === 'no_flee') {
      c.progress += 1;
      updateChallengeUI();
      if (c.progress >= 2) completeChallenge();
    }
  }

  function onFleeResolved() {
    const c = state.challenge;
    if (!c || c.done || c.failed) return;
    if (c.goal === 'no_flee') {
      c.failed = true;
      Game.render.appendChronicle('💀 Défi raté : tu as fui.', 'threat');
      updateChallengeUI();
    }
  }

  function completeChallenge() {
    const c = state.challenge;
    if (!c || c.done) return;
    c.done = true;
    state.gold += c.reward_gold;
    Game.render.updateStatsUI(0, c.reward_gold);
    Game.render.appendChronicle(`🏆 Défi réussi ! +${c.reward_gold}◇`, 'floor');
    Game.render.showEvent(
      '🏆',
      'Défi réussi',
      `« ${c.taunt} » — Le Maître paie : +${c.reward_gold} or.`,
      '',
      'Rare. Ne t’y habitue pas.'
    );
    rememberDeed(`Défi « ${c.title} » réussi`);
    state.dmMoodScore = Game.utils.clamp((state.dmMoodScore || 0) + 1, -2, 2);
    syncMoodFromScore();
    updateMoodUI();
    updateChallengeUI();
  }

  async function askChat(question) {
    const q = String(question || '').trim().slice(0, 160);
    if (!q || state.busy || state.gameOver) return;
    if (state.gold < 2) {
      Game.render.showEvent('🗣️', 'Silence', 'Le Maître n’écoute pas les pauvres. (2◇)');
      return;
    }
    state.gold -= 2;
    Game.render.updateStatsUI(0, -2);
    Game.render.setBusy(true, 'Le Maître écoute…');
    const { data, source, online } = await Game.api.askDM('CHAT', { question: q });
    Game.render.setBusy(false);
    Game.render.updateDmStatus(online);
    Game.render.showEvent('🗣️', 'Le Maître répond', data.reply, source, 'Chaque mot a un prix.');
    Game.render.appendChronicle(`🗣️ Toi : ${q}`);
    Game.render.appendChronicle(`🎭 ${data.reply}`);
    Game.render.clearActions();
    await typewrite(els.eventDesc, data.reply, 14);
  }

  async function maybeFork() {
    if (state.gameOver || state.pendingEvent || Math.random() > 0.28) return false;
    Game.render.setBusy(true, 'Le Maître tend un carrefour…');
    const { data, source, online } = await Game.api.askDM('FORK', {});
    Game.render.setBusy(false);
    Game.render.updateDmStatus(online);

    const a = data.choice_a || { label: 'Avancer', effect: 'gold', value: 5 };
    const b = data.choice_b || { label: 'Reculer', effect: 'heal', value: 8 };

    Game.render.showEvent(
      '🛤️',
      data.title || 'Carrefour',
      data.prompt || 'Deux chemins. Un seul orgueil.',
      source,
      data.dm_whisper || 'Choisis mal. Je préfère.'
    );
    await typewrite(els.eventDesc, data.prompt || 'Deux chemins…', 12);

    Game.render.clearActions();
    state.pendingEvent = { type: 'FORK', _fork: true };

    const apply = (choice) => {
      state.pendingEvent = null;
      let msg = choice.result || 'Ainsi soit-il.';
      if (choice.effect === 'gold') {
        const g = Number(choice.value) || 5;
        state.gold = Math.max(0, state.gold + g);
        Game.render.updateStatsUI(0, g);
        msg = choice.result || `${g > 0 ? '+' : ''}${g}◇`;
      } else if (choice.effect === 'heal') {
        const h = Number(choice.value) || 10;
        state.hp = Game.utils.clamp(state.hp + h, 0, state.maxHp);
        Game.render.updateStatsUI(h, 0);
        msg = choice.result || `+${h} PV`;
      } else if (choice.effect === 'damage') {
        const d = -Math.abs(Number(choice.value) || 12);
        state.hp = Game.utils.clamp(state.hp + d, 0, state.maxHp);
        Game.render.updateStatsUI(d, 0);
        msg = choice.result || `${d} PV`;
      } else if (choice.effect === 'curse') {
        state.buffs.nextTrapAmp = true;
        if (Game.shop) Game.shop.refreshBuffBar();
        msg = choice.result || 'Un piège futur sera pire.';
      }
      rememberDeed(`Carrefour : ${choice.label}`);
      Game.render.appendChronicle(`🛤️ ${choice.label} → ${msg}`);
      Game.render.showEvent('🛤️', choice.label, msg, '', data.dm_whisper);
      Game.render.clearActions();
      Game.render.renderGrid();
      if (state.hp <= 0) {
        Game.logic.triggerGameOverPublic();
      }
    };

    Game.render.addAction(a.label || 'Choix A', 'btn-continue px-4 py-2', () => apply(a));
    Game.render.addAction(b.label || 'Choix B', 'btn-loot px-4 py-2', () => apply(b));
    return true;
  }

  async function lowHpDrama() {
    if (state.dramaAlertUsed || state.hp > 30 || state.hp <= 0) return;
    state.dramaAlertUsed = true;
    const { data, online } = await Game.api.askDM('ALERT', {});
    Game.render.updateDmStatus(online);
    Game.render.appendChronicle(`🩸 ${data.line}`, 'threat');
    if (els.dmWhisper) {
      els.dmWhisper.classList.remove('hidden');
      await typewrite(els.dmWhisper, data.line, 18);
    }
  }

  async function streakComment(count) {
    if (![3, 5, 7].includes(count)) return;
    const { data, online } = await Game.api.askDM('NARRATION', {
      action: 'accept',
      title: 'Exploration',
      type: 'EMPTY',
      outcome: `série de ${count} cases explorées d’affilée`,
    });
    Game.render.updateDmStatus(online);
    Game.render.appendChronicle(`🔥 Série ×${count} — ${data.line}`);
  }

  // ---------- Énigme ----------

  async function requestRiddle({ free = false } = {}) {
    if (state.busy || state.gameOver || state.pendingEvent) return;
    if (state.riddleUsedThisFloor) {
      Game.render.showEvent('🧩', 'Énigme', 'Une seule énigme par étage. Le Maître n’est pas une tombola.');
      return;
    }
    if (!free) {
      if (state.gold < RIDDLE_COST) {
        Game.render.showEvent('🧩', 'Énigme', `Il faut ${RIDDLE_COST}◇ pour jouer.`);
        return;
      }
      state.gold -= RIDDLE_COST;
      Game.render.updateStatsUI(0, -RIDDLE_COST);
    }

    state.riddleUsedThisFloor = true;
    Game.render.setBusy(true, 'Le Maître pose une énigme…');
    const { data, source, online } = await Game.api.askDM('RIDDLE', {});
    Game.render.setBusy(false);
    Game.render.updateDmStatus(online);

    Game.render.showEvent('🧩', 'Énigme du Maître', data.riddle, source, 'Une réponse. Un prix.');
    await typewrite(els.eventDesc, data.riddle, 12);
    Game.render.appendChronicle(`🧩 ${data.riddle}`, 'oracle');
    Game.render.clearActions();
    state.pendingEvent = { type: 'RIDDLE', _riddle: true };

    data.choices.forEach((label, idx) => {
      Game.render.addAction(label, 'btn-continue px-4 py-2 text-sm', () => resolveRiddle(idx, data));
    });
  }

  function resolveRiddle(choiceIdx, data) {
    state.pendingEvent = null;
    Game.render.clearActions();
    const ok = choiceIdx === data.correct;
    if (ok) {
      const g = data.reward_gold || 10;
      const h = data.reward_hp || 0;
      state.gold += g;
      if (h) state.hp = Game.utils.clamp(state.hp + h, 0, state.maxHp);
      Game.render.updateStatsUI(h, g);
      Game.render.showEvent('🧩', 'Juste !', data.success, '', 'Rare. Tu réfléchis.');
      Game.render.appendChronicle(`🧩 Bonne réponse — +${g}◇`, 'floor');
      rememberDeed('Énigme résolue');
      state.dmMoodScore = Game.utils.clamp((state.dmMoodScore || 0) + 1, -2, 2);
    } else {
      const dmg = -12;
      state.hp = Game.utils.clamp(state.hp + dmg, 0, state.maxHp);
      Game.render.updateStatsUI(dmg, 0);
      Game.render.showEvent('🧩', 'Faux…', data.fail, '', 'L’ombre applaudit.');
      Game.render.appendChronicle(`🧩 Mauvaise réponse — ${dmg} PV`, 'threat');
      rememberDeed('Énigme ratée');
      state.dmMoodScore = Game.utils.clamp((state.dmMoodScore || 0) - 1, -2, 2);
    }
    syncMoodFromScore();
    updateMoodUI();
    if (state.hp <= 0) {
      Game.logic.triggerGameOverPublic();
    }
  }

  async function maybeOfferRiddle() {
    if (state.riddleUsedThisFloor || state.pendingEvent || state.gameOver) return;
    if (Math.random() > 0.15) return;
    Game.render.appendChronicle('🧩 Le Maître propose une énigme gratuite…', 'oracle');
    await requestRiddle({ free: true });
  }

  // ---------- Verdict d'étage ----------

  async function deliverVerdict() {
    Game.render.setBusy(true, 'Le Maître rend son verdict…');
    const { data, source, online } = await Game.api.askDM('VERDICT', {});
    Game.render.setBusy(false);
    Game.render.updateDmStatus(online);

    const bonus = data.bonus_gold || 10;
    state.gold += bonus;
    Game.render.updateStatsUI(0, bonus);
    rememberTitle(data.title);
    rememberDeed(`Verdict : ${data.title}`);
    rememberTheme(state.floorTheme);

    Game.render.showEvent(
      '📜',
      `Verdict — ${data.title}`,
      `${data.verdict} (+${bonus}◇)`,
      source,
      'Un titre de plus sur ta tombe future.'
    );
    Game.render.appendChronicle(`📜 « ${data.title} » — ${data.verdict} (+${bonus}◇)`, 'floor');
    await typewrite(els.eventDesc, `${data.verdict} (+${bonus}◇)`, 12);
    return data;
  }

  // ---------- Murmures ambiants ----------

  function pulseAvatar() {
    if (!els.aiAvatar) return;
    els.aiAvatar.classList.remove('is-whisper');
    // reflow
    void els.aiAvatar.offsetWidth;
    els.aiAvatar.classList.add('is-whisper');
  }

  function stopWhispers() {
    if (whisperTimer) {
      clearTimeout(whisperTimer);
      whisperTimer = null;
    }
    whisperBusy = false;
  }

  function scheduleWhisper() {
    stopWhispers();
    const span = WHISPER_MAX_MS - WHISPER_MIN_MS;
    const delay = WHISPER_MIN_MS + Math.floor(Math.random() * span);
    whisperTimer = setTimeout(runWhisper, delay);
  }

  async function runWhisper() {
    whisperTimer = null;
    const shopOpen = els.shopScreen?.classList.contains('is-open');
    if (
      !els.app?.classList.contains('is-live') ||
      state.busy ||
      state.gameOver ||
      shopOpen ||
      whisperBusy
    ) {
      scheduleWhisper();
      return;
    }

    whisperBusy = true;
    try {
      const { data, online } = await Game.api.askDM('WHISPER', {});
      Game.render.updateDmStatus(online);
      if (data.whisper && !state.busy && !state.gameOver) {
        Game.render.appendChronicle(`💨 ${data.whisper}`);
        pulseAvatar();
        if (els.dmWhisper && !state.pendingEvent) {
          els.dmWhisper.classList.remove('hidden');
          els.dmWhisper.textContent = data.whisper;
        }
      }
    } catch {
      /* ignore */
    }
    whisperBusy = false;
    if (!state.gameOver && els.app?.classList.contains('is-live')) {
      scheduleWhisper();
    }
  }

  function startWhispers() {
    stopWhispers();
    scheduleWhisper();
  }

  // ---------- Dés du Destin ----------

  function applyFateEffect(data) {
    const effect = data.effect;
    const value = Number(data.value) || 8;
    if (effect === 'gold') {
      state.gold += value;
      Game.render.updateStatsUI(0, value);
      return `+${value}◇`;
    }
    if (effect === 'heal') {
      state.hp = Game.utils.clamp(state.hp + value, 0, state.maxHp);
      Game.render.updateStatsUI(value, 0);
      return `+${value} PV`;
    }
    if (effect === 'damage') {
      const d = -Math.abs(value);
      state.hp = Game.utils.clamp(state.hp + d, 0, state.maxHp);
      Game.render.updateStatsUI(d, 0);
      return `${d} PV`;
    }
    if (effect === 'curse') {
      state.buffs.nextTrapAmp = true;
      if (Game.shop) Game.shop.refreshBuffBar();
      return 'malédiction (piège +)';
    }
    if (effect === 'bless') {
      state.dmMoodScore = Game.utils.clamp((state.dmMoodScore || 0) + 1, -2, 2);
      syncMoodFromScore();
      updateMoodUI();
      return 'humeur du Maître +';
    }
    if (effect === 'reveal') {
      const { isAdjacent } = Game.utils;
      const fog = state.cells.filter(
        (c) => !c.revealed && isAdjacent(state.playerX, state.playerY, c.x, c.y)
      );
      for (const c of fog) {
        c.revealed = true;
        c.type = c.type || 'EMPTY';
        c.emoji = c.emoji || '👁️';
        c.title = c.title || 'Zone entrevue';
        c.description = c.description || 'Révélée par les dés.';
        c.eventApplied = true;
      }
      const rescued = Game.api.ensureKeyReachable && Game.api.ensureKeyReachable();
      Game.render.renderGrid();
      if (rescued) {
        Game.render.appendChronicle('🗝️ Les dés révèlent aussi une clé — marchez dessus.');
        return fog.length
          ? `${fog.length} case(s) + une clé`
          : 'une clé révélée';
      }
      return fog.length ? `${fog.length} case(s) révélée(s)` : 'rien à révéler';
    }
    return '…';
  }

  async function rollFate() {
    if (state.busy || state.gameOver || state.pendingEvent) return;
    if (state.gold < FATE_COST) {
      Game.render.showEvent('🎲', 'Dés du Destin', `Il faut ${FATE_COST}◇ pour tenter le sort.`);
      return;
    }
    state.gold -= FATE_COST;
    Game.render.updateStatsUI(0, -FATE_COST);
    Game.render.setBusy(true, 'Les dés tournent…');
    const { data, source, online } = await Game.api.askDM('FATE', {});
    Game.render.setBusy(false);
    Game.render.updateDmStatus(online);

    const summary = applyFateEffect(data);
    rememberDeed(`Destin : ${data.title} (${summary})`);
    Game.render.showEvent(
      '🎲',
      data.title || 'Destin',
      `${data.line} (${summary})`,
      source,
      data.dm_whisper || 'Le hasard a mauvais goût.'
    );
    await typewrite(els.eventDesc, `${data.line} (${summary})`, 12);
    Game.render.appendChronicle(`🎲 ${data.title} — ${summary}`);
    Game.render.clearActions();
    pulseAvatar();
    if (state.hp <= 0) Game.logic.triggerGameOverPublic();
  }

  // ---------- Pacte de miséricorde ----------

  async function maybeBargain() {
    if (
      state.bargainUsedThisFloor ||
      state.gameOver ||
      state.pendingEvent ||
      state.hp > 25 ||
      state.hp <= 0 ||
      state.gold < 4
    ) {
      return false;
    }
    state.bargainUsedThisFloor = true;
    Game.render.setBusy(true, 'Le Maître tend un pacte…');
    const { data, source, online } = await Game.api.askDM('BARGAIN', {});
    Game.render.setBusy(false);
    Game.render.updateDmStatus(online);

    const cost = Math.min(data.cost_gold, state.gold);
    if (cost < 4) {
      Game.render.appendChronicle('🕯️ Le Maître retire son pacte — trop pauvre.', 'threat');
      return false;
    }
    Game.render.showEvent(
      '🕯️',
      data.title || 'Pacte',
      `${data.pitch} (${cost}◇ → +${data.heal_hp} PV)`,
      source,
      data.dm_whisper
    );
    await typewrite(els.eventDesc, data.pitch, 12);
    Game.render.appendChronicle(`🕯️ Pacte proposé : ${cost}◇ pour +${data.heal_hp} PV`, 'threat');
    Game.render.clearActions();
    state.pendingEvent = { type: 'BARGAIN', _bargain: true };

    const accept = () => {
      state.pendingEvent = null;
      if (state.gold < cost) {
        Game.render.showEvent('🕯️', 'Pacte raté', 'Tu n’as même plus l’or. Pathétique.');
        Game.render.clearActions();
        return;
      }
      state.gold -= cost;
      state.hp = Game.utils.clamp(state.hp + data.heal_hp, 0, state.maxHp);
      Game.render.updateStatsUI(data.heal_hp, -cost);
      rememberDeed('Pacte de miséricorde accepté');
      state.dmMoodScore = Game.utils.clamp((state.dmMoodScore || 0) + 1, -2, 2);
      syncMoodFromScore();
      updateMoodUI();
      Game.render.showEvent('🕯️', 'Pacte scellé', data.accept_line, '', data.dm_whisper);
      Game.render.appendChronicle(`🕯️ Pacte accepté (−${cost}◇, +${data.heal_hp} PV)`, 'floor');
      Game.render.clearActions();
    };

    const refuse = () => {
      state.pendingEvent = null;
      rememberDeed('Pacte refusé');
      state.dmMoodScore = Game.utils.clamp((state.dmMoodScore || 0) - 1, -2, 2);
      syncMoodFromScore();
      updateMoodUI();
      Game.render.showEvent('🕯️', 'Orgueil', data.refuse_line, '', 'Comme tu voudras.');
      Game.render.appendChronicle('🕯️ Pacte refusé.', 'threat');
      Game.render.clearActions();
    };

    if (state.gold >= cost && cost > 0) {
      Game.render.addAction(`Payer ${cost}◇`, 'btn-loot px-4 py-2', accept);
    }
    Game.render.addAction('Refuser', 'btn-ghost px-4 py-2', refuse);
    return true;
  }

  // ---------- Taunt de la clé / porte ----------

  async function doorTaunt() {
    if (state.doorTauntDone || state.gameOver) return;
    state.doorTauntDone = true;
    try {
      const { data, online } = await Game.api.askDM('DOOR_TAUNT', {});
      Game.render.updateDmStatus(online);
      Game.render.appendChronicle(`🚪 ${data.line}`, 'oracle');
      if (els.dmWhisper && data.line) {
        els.dmWhisper.classList.remove('hidden');
        els.dmWhisper.textContent = data.line;
      }
      pulseAvatar();
    } catch {
      /* ignore */
    }
  }

  Game.drama = {
    typewrite,
    flushTypewrite,
    rollOmen,
    checkOmen,
    requestChallenge,
    onExploreProgress,
    onFightResolved,
    onFleeResolved,
    askChat,
    maybeFork,
    lowHpDrama,
    streakComment,
    updateOmenUI,
    updateChallengeUI,
    updateMoodUI,
    updateMoodAfter,
    updateLegendUI,
    rememberDeed,
    rememberTheme,
    rememberTitle,
    echoPastFloor,
    requestRiddle,
    maybeOfferRiddle,
    deliverVerdict,
    startWhispers,
    stopWhispers,
    syncMoodFromScore,
    rollFate,
    maybeBargain,
    doorTaunt,
  };
})();
