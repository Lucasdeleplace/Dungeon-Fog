/**
 * État global de la partie + références DOM + utilitaires purs.
 *
 * Dépend de : constants.js
 * Expose : window.Game.state, window.Game.els, window.Game.utils
 */
(function () {
  'use strict';

  const { MAX_HP } = Game.CONFIG;

  Game.state = {
    floor: 1,
    hp: MAX_HP,
    maxHp: MAX_HP,
    gold: 0,
    keys: 0,
    armor: 0,
    playerX: 0,
    playerY: 0,
    cells: [],
    cellEls: new Map(),
    gridBuilt: false,
    busy: false,
    pendingEvent: null,
    keySpawned: false,
    gameOver: false,
    apiKey: '',
    // --- Maître du Donjon (IA) ---
    floorTheme: '',
    floorEmoji: '🏰',
    floorMood: '',
    floorThreat: '',
    dmOnline: false,       // true si le dernier appel Gemini a réussi
    oracleUsedThisFloor: false,
    roomsExplored: 0,
    exploreStreak: 0,
    /** Présage d'étage : { text, trigger, reward, done } */
    omen: null,
    /** Défi du Maître : { title, brief, goal, reward_gold, taunt, progress, done, failed } */
    challenge: null,
    dramaAlertUsed: false,
    /** Humeur du Maître : score -2..+2 → cruel / annoyed / neutral / fascinated */
    dmMoodScore: 0,
    dmMood: 'neutral',
    dmMoodLine: '',
    /** Mémoire narrative pour enrichir les prompts IA */
    memory: {
      themes: [],
      titles: [],
      lastDeed: '',
    },
    riddleUsedThisFloor: false,
    bargainUsedThisFloor: false,
    doorTauntDone: false,
    /** Titre de légende affiché (dernier verdict) */
    legendTitle: '',
    /** Effets boutique actifs (consommés à l'usage) */
    buffs: {
      nextFleeFree: false,
      nextFightHalf: false,
      nextTreasureDouble: false,
      nextTrapAmp: false,
      nextRoomBias: null,
      rerollNextRoom: false,
    },
  };

  const $ = (id) => document.getElementById(id);

  Game.els = {
    startScreen: $('start-screen'),
    gameoverScreen: $('gameover-screen'),
    gameoverMsg: $('gameover-msg'),
    app: $('app'),
    grid: $('grid'),
    gridWrap: $('grid-wrap'),
    loading: $('loading-overlay'),
    loadingText: $('loading-text'),
    floorLabel: $('floor-label'),
    apiKeyInput: $('api-key-input'),
    apiKeyHeader: $('api-key-header'),
    hpText: $('hp-text'),
    hpBar: $('hp-bar'),
    hpBlock: $('hp-block'),
    goldText: $('gold-text'),
    goldStat: $('gold-stat'),
    keyText: $('key-text'),
    keyStat: $('key-stat'),
    armorText: $('armor-text'),
    armorStat: $('armor-stat'),
    eventEmoji: $('event-emoji'),
    eventTitle: $('event-title'),
    eventDesc: $('event-desc'),
    eventPanel: $('event-panel'),
    actionButtons: $('action-buttons'),
    sourceBadge: $('source-badge'),
    floatAnchor: $('float-anchor'),
    btnStart: $('btn-start'),
    btnRestart: $('btn-restart'),
    // Panel Maître IA
    dmStatus: $('dm-status'),
    dmTheme: $('dm-theme'),
    dmChronicle: $('dm-chronicle'),
    btnOracle: $('btn-oracle'),
    dmWhisper: $('dm-whisper'),
    aiThinking: $('ai-thinking'),
    aiThinkingText: $('ai-thinking-text'),
    actionsIdle: $('actions-idle'),
    btnShop: $('btn-shop'),
    shopScreen: $('shop-screen'),
    shopList: $('shop-list'),
    shopClose: $('shop-close'),
    shopGold: $('shop-gold'),
    buffBar: $('buff-bar'),
    omenBanner: $('omen-banner'),
    challengeBanner: $('challenge-banner'),
    btnChallenge: $('btn-challenge'),
    dmChatInput: $('dm-chat-input'),
    btnDmChat: $('btn-dm-chat'),
    dmMoodChip: $('dm-mood-chip'),
    btnRiddle: $('btn-riddle'),
    btnFate: $('btn-fate'),
    legendChip: $('legend-chip'),
    aiAvatar: document.querySelector('.ai-avatar'),
  };

  Game.utils = {
    clamp(n, min, max) {
      return Math.max(min, Math.min(max, n));
    },
    isAdjacent(x1, y1, x2, y2) {
      const dx = Math.abs(x1 - x2);
      const dy = Math.abs(y1 - y2);
      return dx + dy === 1;
    },
    cellAt(x, y) {
      return Game.state.cells.find((c) => c.x === x && c.y === y);
    },
  };
})();
