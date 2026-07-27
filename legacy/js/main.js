/**
 * Point d'entrée : démarrage / reset + câblage des événements.
 *
 * Dépend de : constants.js, state.js, api.js, render.js, game.js, drama.js, shop.js
 */
(function () {
  'use strict';

  const { MAX_HP, STORAGE_KEY } = Game.CONFIG;
  const state = Game.state;
  const els = Game.els;
  const { renderGrid, updateStatsUI, clearActions, updateOracleButton } = Game.render;
  const { initFloor, beginFloorNarrative, handleCellActivate, consultOracle } = Game.logic;

  async function startGame() {
    state.apiKey = els.apiKeyInput.value.trim() || localStorage.getItem(STORAGE_KEY) || '';
    if (state.apiKey) {
      localStorage.setItem(STORAGE_KEY, state.apiKey);
      els.apiKeyHeader.value = state.apiKey;
    }
    if (Game.api.resetCircuitBreaker) Game.api.resetCircuitBreaker();

    state.floor = 1;
    state.hp = MAX_HP;
    state.maxHp = MAX_HP;
    state.gold = 20; // Oracle + boutique + chat possibles tôt
    state.keys = 0;
    state.armor = 0;
    state.floorTheme = '';
    state.dmOnline = false;
    state.dramaAlertUsed = false;
    state.exploreStreak = 0;
    state.omen = null;
    state.challenge = null;
    state.riddleUsedThisFloor = false;
    state.bargainUsedThisFloor = false;
    state.doorTauntDone = false;
    state.legendTitle = '';
    state.dmMoodScore = 0;
    state.dmMood = 'neutral';
    state.dmMoodLine = '';
    state.memory = { themes: [], titles: [], lastDeed: '' };
    state.buffs = {
      nextFleeFree: false,
      nextFightHalf: false,
      nextTreasureDouble: false,
      nextTrapAmp: false,
      nextRoomBias: null,
      rerollNextRoom: false,
    };

    if (Game.drama) Game.drama.stopWhispers();

    initFloor();
    updateStatsUI();
    renderGrid();
    clearActions();
    if (Game.drama) {
      Game.drama.updateOmenUI();
      Game.drama.updateChallengeUI();
      Game.drama.updateMoodUI();
      Game.drama.updateLegendUI();
    }

    els.startScreen.classList.add('is-hidden');
    els.gameoverScreen.classList.remove('is-open');
    els.app.classList.add('is-live');

    await beginFloorNarrative();
    updateOracleButton();
    if (Game.shop) {
      Game.shop.refreshBuffBar();
      // Prépare le DOM boutique hors clic (ouverture instantanée ensuite)
      requestAnimationFrame(() => Game.shop.render());
    }
  }

  function restartGame() {
    els.gameoverScreen.classList.remove('is-open');
    startGame();
  }

  els.btnStart.addEventListener('click', startGame);
  els.btnRestart.addEventListener('click', restartGame);

  els.apiKeyHeader.addEventListener('change', () => {
    state.apiKey = els.apiKeyHeader.value.trim();
    if (state.apiKey) localStorage.setItem(STORAGE_KEY, state.apiKey);
    if (Game.api.resetCircuitBreaker) Game.api.resetCircuitBreaker();
  });

  if (els.btnOracle) {
    els.btnOracle.addEventListener('click', () => consultOracle());
  }
  if (els.btnChallenge) {
    els.btnChallenge.addEventListener('click', () => Game.drama.requestChallenge());
  }
  if (els.btnRiddle) {
    els.btnRiddle.addEventListener('click', () => Game.drama.requestRiddle());
  }
  if (els.btnFate) {
    els.btnFate.addEventListener('click', () => Game.drama.rollFate());
  }
  if (els.btnDmChat) {
    els.btnDmChat.addEventListener('click', () => {
      const q = els.dmChatInput?.value || '';
      Game.drama.askChat(q);
      if (els.dmChatInput) els.dmChatInput.value = '';
    });
  }
  if (els.dmChatInput) {
    els.dmChatInput.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      Game.drama.askChat(els.dmChatInput.value);
      els.dmChatInput.value = '';
    });
  }
  if (els.btnShop) {
    els.btnShop.addEventListener('click', () => Game.shop.open());
  }
  if (els.shopClose) {
    els.shopClose.addEventListener('click', () => Game.shop.close());
  }
  if (els.shopScreen) {
    els.shopScreen.addEventListener('click', (e) => {
      if (e.target === els.shopScreen) Game.shop.close();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && Game.shop) Game.shop.close();
  });

  els.grid.addEventListener('click', (e) => {
    const cellDiv = e.target.closest('.cell');
    if (!cellDiv) return;
    handleCellActivate(Number(cellDiv.dataset.x), Number(cellDiv.dataset.y));
  });
  els.grid.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const cellDiv = e.target.closest('.cell');
    if (!cellDiv) return;
    e.preventDefault();
    handleCellActivate(Number(cellDiv.dataset.x), Number(cellDiv.dataset.y));
  });

  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    els.apiKeyInput.value = saved;
    els.apiKeyHeader.value = saved;
  }

  els.apiKeyInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') startGame();
  });
})();
