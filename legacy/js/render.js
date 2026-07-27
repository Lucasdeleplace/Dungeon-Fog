/**
 * Couche de présentation : grille (DOM persistant), stats, journal,
 * overlay de chargement, textes flottants.
 *
 * Dépend de : constants.js, state.js
 * Expose : window.Game.render.*
 *
 * Règle du module : on ne mute jamais Game.state ici, on se contente de
 * refléter son contenu à l'écran. Toute décision de gameplay vit dans
 * game.js.
 */
(function () {
  'use strict';

  const { GRID_SIZE } = Game.CONFIG;
  const state = Game.state;
  const els = Game.els;
  const { isAdjacent } = Game.utils;

  function fogGlyphSvg() {
    return `
      <svg class="glyph w-8 h-8 sm:w-10 sm:h-10 text-zinc-500" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M20 4 L24 16 L36 20 L24 24 L20 36 L16 24 L4 20 L16 16 Z" stroke="currentColor" stroke-width="1.2" opacity="0.7"/>
        <circle cx="20" cy="20" r="3" fill="currentColor" opacity="0.5"/>
      </svg>
    `;
  }

  // ---------------------------------------------------------------
  // Les 25 nœuds DOM sont créés UNE SEULE FOIS puis seulement mis à
  // jour à chaque renderGrid(). C'est indispensable pour que la
  // transition CSS du flip 3D (.revealed) s'anime réellement : si on
  // recréait les cases à chaque rendu, la classe "revealed" serait
  // déjà présente à l'insertion du nœud et le navigateur n'aurait
  // aucun état "avant" à partir duquel transitionner.
  // ---------------------------------------------------------------
  function buildGridDomIfNeeded() {
    if (state.gridBuilt) return;
    els.grid.innerHTML = '';
    state.cellEls.clear();

    // Ordre d'affichage : rangée du haut (y=4) vers le bas (y=0)
    for (let displayRow = 0; displayRow < GRID_SIZE; displayRow++) {
      const y = GRID_SIZE - 1 - displayRow;
      for (let x = 0; x < GRID_SIZE; x++) {
        const root = document.createElement('div');
        root.className = 'cell';
        root.setAttribute('role', 'gridcell');
        root.setAttribute('tabindex', '0');
        root.dataset.x = String(x);
        root.dataset.y = String(y);
        root.innerHTML = `
          <div class="cell-inner">
            <div class="cell-face cell-front fog-pattern">
              ${fogGlyphSvg()}
            </div>
            <div class="cell-face cell-back">
              <span class="cell-emoji text-2xl sm:text-3xl select-none drop-shadow-lg"></span>
            </div>
          </div>
        `;
        els.grid.appendChild(root);
        state.cellEls.set(`${x}_${y}`, {
          root,
          emojiSpan: root.querySelector('.cell-emoji'),
        });
      }
    }
    state.gridBuilt = true;
  }

  // Met à jour l'apparence des 25 cases existantes en fonction de
  // l'état courant, sans jamais toucher au DOM (pas de création/
  // destruction de nœuds) : c'est ce qui permet aux transitions CSS
  // de fonctionner et évite de ré-attacher des listeners.
  function renderGrid() {
    buildGridDomIfNeeded();

    for (const cell of state.cells) {
      const refs = state.cellEls.get(`${cell.x}_${cell.y}`);
      if (!refs) continue;

      const isPlayer = state.playerX === cell.x && state.playerY === cell.y;
      const adjacent = isAdjacent(state.playerX, state.playerY, cell.x, cell.y);
      const interactable = !state.busy && !state.gameOver && !state.pendingEvent;
      const canMoveHere = interactable && adjacent && !isPlayer;
      const canRetryExit = interactable && isPlayer && cell.type === 'EXIT';
      const clickable = canMoveHere || canRetryExit;

      refs.root.classList.toggle('revealed', cell.revealed);
      refs.root.classList.toggle('player-here', isPlayer);
      refs.root.classList.toggle('exit-cell', cell.type === 'EXIT');
      refs.root.classList.toggle('clickable', clickable);
      refs.root.classList.toggle('locked', state.busy);
      refs.root.style.cursor = clickable ? 'pointer' : '';

      const emoji = isPlayer && cell.type !== 'EXIT' ? '🧙‍♂️' : (cell.emoji || '❓');
      refs.emojiSpan.textContent = cell.revealed ? emoji : '';
    }
  }

  function setBusy(busy, message) {
    state.busy = busy;
    els.gridWrap.classList.toggle('busy', busy);
    els.loading.classList.toggle('is-on', busy);
    if (els.aiThinking) {
      els.aiThinking.classList.toggle('is-on', busy);
      if (busy && message && els.aiThinkingText) {
        els.aiThinkingText.textContent = message;
      }
    }
    if (busy && message && els.loadingText) {
      els.loadingText.textContent = message;
    }
    updateOracleButton();
    renderGrid();
  }

  function updateDmStatus(online, detail = '') {
    if (!els.dmStatus) return;
    els.dmStatus.classList.remove('dm-status-online', 'dm-status-offline');
    if (online) {
      els.dmStatus.textContent = detail || 'Gemini actif — invention en direct';
      els.dmStatus.classList.add('dm-status-online');
    } else {
      els.dmStatus.textContent = detail || 'Maître Spectral — narration locale';
      els.dmStatus.classList.add('dm-status-offline');
    }
  }

  function setFloorThemeUI(theme, emoji, mood) {
    if (els.dmTheme) {
      els.dmTheme.textContent = `${emoji || ''} ${theme}`.trim();
      els.dmTheme.title = mood || '';
    }
    els.floorLabel.textContent = `Étage ${state.floor}${theme ? ' · ' + theme : ''}`;
  }

  function clearChronicle() {
    if (els.dmChronicle) els.dmChronicle.innerHTML = '';
  }

  function appendChronicle(text, kind = '') {
    if (!els.dmChronicle || !text) return;
    const line = document.createElement('div');
    line.className = `dm-log-line${kind ? ` ${kind}` : ''}`;
    line.textContent = text;
    els.dmChronicle.prepend(line);
    while (els.dmChronicle.children.length > 20) {
      els.dmChronicle.removeChild(els.dmChronicle.lastChild);
    }
  }

  function showWhisper(text) {
    if (!els.dmWhisper) return;
    if (text) {
      els.dmWhisper.textContent = text;
      els.dmWhisper.classList.remove('hidden');
    } else {
      els.dmWhisper.textContent = '';
      els.dmWhisper.classList.add('hidden');
    }
  }

  function updateOracleButton() {
    if (!els.btnOracle) return;
    const cost = Game.CONFIG.ORACLE_COST;
    const used = state.oracleUsedThisFloor;
    const broke = state.gold < cost;
    els.btnOracle.disabled = used || broke || state.busy || state.gameOver || !!state.pendingEvent;
    if (used) els.btnOracle.textContent = 'Oracle (utilisé)';
    else if (broke) els.btnOracle.textContent = `Oracle (${cost}◇)`;
    else els.btnOracle.textContent = `Oracle (${cost}◇)`;
  }

  function flashStat(el, kind) {
    el.classList.remove('stat-flash-dmg', 'stat-flash-heal');
    void el.offsetWidth;
    el.classList.add(kind === 'dmg' ? 'stat-flash-dmg' : 'stat-flash-heal');
  }

  function spawnFloat(value) {
    if (!value) return;
    const node = document.createElement('div');
    node.className = 'damage-float';
    node.style.color = value < 0 ? '#fb7185' : '#34d399';
    node.textContent = (value > 0 ? '+' : '') + value + ' PV';
    els.floatAnchor.appendChild(node);
    setTimeout(() => node.remove(), 1000);
  }

  function updateStatsUI(deltaHp = 0, deltaGold = 0) {
    const pct = (state.hp / state.maxHp) * 100;
    document.documentElement.style.setProperty('--hp-pct', pct + '%');
    els.hpText.textContent = `${state.hp}/${state.maxHp}`;
    els.hpBar.classList.toggle('heal', deltaHp > 0);
    els.goldText.textContent = String(state.gold);
    els.keyText.textContent = String(state.keys);
    els.armorText.textContent = String(state.armor);

    if (deltaHp < 0) {
      flashStat(els.hpBlock, 'dmg');
      els.grid.classList.remove('shake');
      void els.grid.offsetWidth;
      els.grid.classList.add('shake');
      spawnFloat(deltaHp);
    } else if (deltaHp > 0) {
      flashStat(els.hpBlock, 'heal');
      spawnFloat(deltaHp);
    }
    if (deltaGold !== 0) {
      flashStat(els.goldStat, deltaGold > 0 ? 'heal' : 'dmg');
    }
    els.floorLabel.textContent = `Étage ${state.floor}`;
    updateOracleButton();
  }

  function showEvent(emoji, title, description, source = '', whisper = '') {
    // Si une machine à écrire tourne, on finalise avant d’écraser
    if (Game.drama && typeof Game.drama.flushTypewrite === 'function') {
      Game.drama.flushTypewrite();
    }
    els.eventPanel.classList.remove('log-enter');
    void els.eventPanel.offsetWidth;
    els.eventPanel.classList.add('log-enter');
    els.eventEmoji.textContent = emoji;
    els.eventTitle.textContent = title;
    els.eventDesc.textContent = description;
    if (els.sourceBadge) els.sourceBadge.textContent = source;
    showWhisper(whisper);
  }

  function clearActions() {
    els.actionButtons.innerHTML = '';
    if (els.actionsIdle) els.actionsIdle.classList.remove('is-hidden');
  }

  function addAction(label, className, onClick) {
    if (els.actionsIdle) els.actionsIdle.classList.add('is-hidden');
    const btn = document.createElement('button');
    btn.className = `btn-action ${className}`;
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    els.actionButtons.appendChild(btn);
    return btn;
  }

  Game.render = {
    renderGrid,
    setBusy,
    flashStat,
    spawnFloat,
    updateStatsUI,
    showEvent,
    clearActions,
    addAction,
    updateDmStatus,
    setFloorThemeUI,
    clearChronicle,
    appendChronicle,
    showWhisper,
    updateOracleButton,
  };
})();
