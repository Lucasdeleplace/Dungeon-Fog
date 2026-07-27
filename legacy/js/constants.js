/**
 * Constantes de configuration et données de fallback local.
 *
 * Aucune dépendance sur les autres fichiers : doit être chargé en
 * premier. Expose `window.Game.CONFIG` et `window.Game.FALLBACK_POOL`.
 */
(function () {
  'use strict';

  window.Game = window.Game || {};

  Game.CONFIG = {
    GRID_SIZE: 5,
    MAX_HP: 100,
    // Noms officiels (doc Google AI, 2026). On n'essaie que 2 modèles
    // max, puis circuit-breaker → fallback local (voir api.js).
    GEMINI_MODELS: ['gemini-3.6-flash', 'gemini-3.5-flash-lite'],
    API_TIMEOUT_MS: 5000,
    MAX_MODEL_ATTEMPTS: 2,
    STORAGE_KEY: 'dungeon_fog_gemini_key',
    TYPES: ['MONSTER', 'TREASURE', 'TRAP', 'HEAL', 'KEY', 'EMPTY'],
    /** Coût en or pour consulter l'Oracle IA */
    ORACLE_COST: 8,
    /** Coût pour une énigme du Maître */
    RIDDLE_COST: 5,
    /** Coût des Dés du Destin */
    FATE_COST: 4,
    /** Intervalle murmures ambiants (ms) */
    WHISPER_MIN_MS: 25000,
    WHISPER_MAX_MS: 40000,
  };

  /** Humeurs du Maître (score -2..+2) */
  Game.MOOD_LEVELS = [
    { id: 'cruel', min: -2, max: -2, label: 'Cruel', emoji: '😈' },
    { id: 'annoyed', min: -1, max: -1, label: 'Agacé', emoji: '😒' },
    { id: 'neutral', min: 0, max: 0, label: 'Neutre', emoji: '🎭' },
    { id: 'fascinated', min: 1, max: 2, label: 'Fasciné', emoji: '✨' },
  ];

  /**
   * Catalogue boutique — pas de +PV/+armure directs.
   * Effets : exploration, risque, narration IA, combat tactique.
   */
  Game.SHOP_CATALOG = [
    {
      id: 'lantern',
      cat: 'Exploration',
      emoji: '🏮',
      name: 'Lanterne',
      cost: 10,
      desc: 'Révèle les cases adjacentes encore dans le brouillard (sans y marcher).',
    },
    {
      id: 'sonar',
      cat: 'Exploration',
      emoji: '📡',
      name: 'Sonar de clé',
      cost: 12,
      desc: 'Dit si la clé est apparue et dans quelle direction.',
    },
    {
      id: 'reroll',
      cat: 'Risque',
      emoji: '🎲',
      name: 'Charme de relance',
      cost: 15,
      desc: 'Relance l’événement en cours, sinon le prochain à explorer.',
    },
    {
      id: 'pact',
      cat: 'Risque',
      emoji: '📜',
      name: 'Pacte doré',
      cost: 10,
      desc: 'Prochain trésor : or ×2. Prochain piège : bien plus dur.',
    },
    {
      id: 'audience',
      cat: 'Narration',
      emoji: '🗣️',
      name: 'Audience',
      cost: 6,
      desc: 'Le Maître vous confie un secret sur cet étage (IA).',
    },
    {
      id: 'wish',
      cat: 'Narration',
      emoji: '✨',
      name: 'Injonction',
      cost: 14,
      desc: 'Impose la prochaine pièce : Trésor ou Soin.',
    },
    {
      id: 'smoke',
      cat: 'Combat',
      emoji: '💨',
      name: 'Poudre de fuite',
      cost: 12,
      desc: 'Prochaine fuite sans dégâts.',
    },
    {
      id: 'temper',
      cat: 'Combat',
      emoji: '🗡️',
      name: 'Lame trempée',
      cost: 15,
      desc: 'Prochain combat : dégâts subis ÷ 2.',
    },
  ];

  /** Thèmes locaux si Gemini ne répond pas — le Maître reste présent. */
  Game.LOCAL_FLOOR_THEMES = [
    { theme: 'Cryptes de Brume', emoji: '🌫️', mood: 'La brume ici se souvient de chaque cri.', threat: 'Quelque chose rampe sous les dalles.' },
    { theme: 'Forge des Os', emoji: '🦴', mood: 'L\'air sent le fer brûlé et la poussière d\'os.', threat: 'Les enclumes cognent toutes seules…' },
    { theme: 'Jardin de Cendres', emoji: '🥀', mood: 'Des fleurs noires s\'ouvrent à votre passage.', threat: 'Le pollen endort les imprudents.' },
    { theme: 'Galerie des Miroirs', emoji: '🪞', mood: 'Vos reflets ne synchronisent plus vos gestes.', threat: 'Un double sourit trop longtemps.' },
    { theme: 'Temple Immersé', emoji: '🌊', mood: 'L\'eau monte jusqu\'aux chevilles, glaciale.', threat: 'Des bulles remontent… trop grosses.' },
    { theme: 'Nid d\'Arachnides', emoji: '🕷️', mood: 'Des fils soyeux vibrent dans le noir.', threat: 'La reine écoute vos pas.' },
  ];

  // Utilisé quand l'API Gemini est indisponible, en timeout, ou qu'aucune
  // clé n'a été saisie : garantit que la partie n'est jamais bloquée.
  Game.FALLBACK_POOL = {
    MONSTER: [
      { title: 'Gobelin Voleur', emoji: '👺', description: 'Un petit gobelin vous saute dessus !', hp_change: -12, gold_change: 5, key_change: 0 },
      { title: 'Squelette Errant', emoji: '💀', description: "Des os cliquettent dans l'ombre.", hp_change: -18, gold_change: 8, key_change: 0 },
      { title: 'Chauve-souris', emoji: '🦇', description: 'Une nuée vous griffe au passage.', hp_change: -8, gold_change: 2, key_change: 0 },
      { title: 'Ogre Affamé', emoji: '👹', description: 'Un ogre rugit et charge !', hp_change: -25, gold_change: 15, key_change: 0 },
    ],
    TREASURE: [
      { title: 'Coffre Rouillé', emoji: '📦', description: 'Quelques pièces brillent dans la poussière.', hp_change: 0, gold_change: 20, key_change: 0 },
      { title: 'Relique Dorée', emoji: '💎', description: "Un joyau pulse d'une lueur tiède.", hp_change: 0, gold_change: 35, key_change: 0 },
      { title: 'Sac de Butin', emoji: '💰', description: 'La chance vous sourit enfin.', hp_change: 0, gold_change: 15, key_change: 0 },
    ],
    TRAP: [
      { title: 'Dalles Piégées', emoji: '⚠️', description: 'Des pointes jaillissent du sol !', hp_change: -15, gold_change: 0, key_change: 0 },
      { title: 'Gaz Toxique', emoji: '☠️', description: 'Une brume âcre vous étouffe.', hp_change: -20, gold_change: -5, key_change: 0 },
      { title: 'Fléchettes', emoji: '🏹', description: 'Des fléchettes sifflent dans le noir.', hp_change: -10, gold_change: 0, key_change: 0 },
    ],
    HEAL: [
      { title: 'Fontaine Sacrée', emoji: '⛲', description: "L'eau claire apaise vos blessures.", hp_change: 25, gold_change: 0, key_change: 0 },
      { title: 'Herbes Curatives', emoji: '🌿', description: 'Vous mâchez des feuilles amères… ça marche.', hp_change: 15, gold_change: 0, key_change: 0 },
      { title: 'Autel de Vie', emoji: '✨', description: 'Une lumière chaude vous enveloppe.', hp_change: 30, gold_change: 0, key_change: 0 },
    ],
    KEY: [
      { title: 'Clé Ancienne', emoji: '🗝️', description: 'Une clé gravée repose sur un socle.', hp_change: 0, gold_change: 0, key_change: 1 },
      { title: 'Garde-Clés', emoji: '🔑', description: 'Vous arrachez la clé à un spectre.', hp_change: -5, gold_change: 0, key_change: 1 },
    ],
    EMPTY: [
      { title: 'Couloir Vide', emoji: '🌫️', description: 'Rien ici… seulement le silence.', hp_change: 0, gold_change: 0, key_change: 0 },
      { title: 'Salle Abandonnée', emoji: '🪨', description: 'Des murs lézardés, pas d\'âme.', hp_change: 0, gold_change: 0, key_change: 0 },
      { title: 'Poussière', emoji: '🕳️', description: 'Vos pas résonnent dans le vide.', hp_change: 0, gold_change: 0, key_change: 0 },
    ],
  };
})();
