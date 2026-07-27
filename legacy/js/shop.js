/**
 * Boutique du donjon — achats en or (exploration / risque / narration / combat).
 *
 * Dépend de : constants.js, state.js, api.js, render.js
 * Expose : window.Game.shop.{open, close, render, refreshBuffBar}
 * Les effets sont consommés dans game.js / api.js via state.buffs.
 */
(function () {
  'use strict';

  const state = Game.state;
  const els = Game.els;
  const catalog = Game.SHOP_CATALOG;

  let built = false;
  let buyButtons = [];

  function refreshBuffBar() {
    if (!els.buffBar) return;
    const b = state.buffs;
    const chips = [];
    if (b.nextFleeFree) chips.push('💨 Fuite sûre');
    if (b.nextFightHalf) chips.push('🗡️ Combat ÷2');
    if (b.nextTreasureDouble) chips.push('📜 Trésor ×2');
    if (b.nextTrapAmp) chips.push('📜 Piège +');
    if (b.nextRoomBias === 'TREASURE') chips.push('✨ → Trésor');
    if (b.nextRoomBias === 'HEAL') chips.push('✨ → Soin');
    if (b.rerollNextRoom) chips.push('🎲 Relance');
    els.buffBar.innerHTML = chips.length
      ? chips.map((c) => `<span class="buff-chip">${c}</span>`).join('')
      : '<span class="buff-empty">Aucun effet boutique actif</span>';
  }

  function canShop() {
    return !state.busy && !state.gameOver && els.app.classList.contains('is-live');
  }

  function updateAffordability() {
    if (els.shopGold) els.shopGold.textContent = String(state.gold);
    for (const btn of buyButtons) {
      const cost = Number(btn.dataset.cost);
      const afford = state.gold >= cost;
      btn.disabled = !afford;
      btn.className = `shop-buy btn-action ${afford ? 'btn-loot' : 'btn-ghost'}`;
      btn.textContent = afford ? `Acheter · ${cost}◇` : `Il faut ${cost}◇`;
    }
  }

  function buildOnce() {
    if (!els.shopList || built) return;

    const byCat = {};
    for (const item of catalog) {
      (byCat[item.cat] || (byCat[item.cat] = [])).push(item);
    }

    // Un seul innerHTML = 1 reflow (évite appendChild en boucle)
    const html = Object.entries(byCat)
      .map(([cat, items]) => {
        const cards = items
          .map(
            (item) => `
          <article class="shop-card">
            <div class="shop-card-top">
              <span class="shop-emoji">${item.emoji}</span>
              <div>
                <h4>${item.name}</h4>
                <p>${item.desc}</p>
              </div>
            </div>
            <button type="button" class="shop-buy btn-action btn-ghost" data-id="${item.id}" data-cost="${item.cost}" disabled>
              Il faut ${item.cost}◇
            </button>
          </article>`
          )
          .join('');
        return `<div class="shop-cat"><h3>${cat}</h3><div class="shop-grid">${cards}</div></div>`;
      })
      .join('');

    els.shopList.innerHTML = html;
    buyButtons = Array.from(els.shopList.querySelectorAll('.shop-buy'));

    // Délégation unique — pas de rebind à chaque ouverture
    els.shopList.addEventListener('click', (e) => {
      const btn = e.target.closest('.shop-buy');
      if (!btn || btn.disabled) return;
      purchase(btn.getAttribute('data-id'));
    });

    built = true;
  }

  function open() {
    if (!canShop()) return;
    buildOnce();
    updateAffordability();
    // Affiche d'abord, mets à jour le HUD hors du chemin critique
    els.shopScreen.classList.add('is-open');
    requestAnimationFrame(refreshBuffBar);
  }

  function close() {
    els.shopScreen.classList.remove('is-open');
  }

  function render() {
    buildOnce();
    updateAffordability();
    refreshBuffBar();
  }

  async function purchase(id) {
    if (!canShop()) return;
    const item = catalog.find((i) => i.id === id);
    if (!item || state.gold < item.cost) return;

    // Wish : choix Trésor / Soin avant paiement
    if (id === 'wish') {
      close();
      Game.render.clearActions();
      Game.render.showEvent(
        '✨',
        'Injonction',
        'Que doit devenir la prochaine pièce explorée ?',
        '',
        'Choisis. Je m’amuser soit avec l’or, soit avec ta naïveté.'
      );
      Game.render.addAction('Forcer un Trésor', 'btn-loot px-4 py-2', () => {
        if (state.gold < item.cost) return;
        state.gold -= item.cost;
        state.buffs.nextRoomBias = 'TREASURE';
        Game.render.updateStatsUI(0, -item.cost);
        Game.render.appendChronicle('✨ Injonction : prochaine pièce = Trésor.');
        Game.render.clearActions();
        Game.render.showEvent('✨', 'Injonction scellée', 'La prochaine case inconnue sera un trésor… en principe.');
        refreshBuffBar();
      });
      Game.render.addAction('Forcer un Soin', 'btn-continue px-4 py-2', () => {
        if (state.gold < item.cost) return;
        state.gold -= item.cost;
        state.buffs.nextRoomBias = 'HEAL';
        Game.render.updateStatsUI(0, -item.cost);
        Game.render.appendChronicle('✨ Injonction : prochaine pièce = Soin.');
        Game.render.clearActions();
        Game.render.showEvent('✨', 'Injonction scellée', 'La prochaine case inconnue sera un soin… en principe.');
        refreshBuffBar();
      });
      Game.render.addAction('Annuler', 'btn-ghost px-4 py-2', () => {
        Game.render.clearActions();
        open();
      });
      return;
    }

    state.gold -= item.cost;
    Game.render.updateStatsUI(0, -item.cost);

    const ok = await applyItem(item);
    if (!ok) {
      // Rembourse si l'effet n'a pas pu s'appliquer (ex: lanterne sans cases)
      state.gold += item.cost;
      Game.render.updateStatsUI(0, item.cost);
      updateAffordability();
      return;
    }

    Game.render.appendChronicle(`${item.emoji} Acheté : ${item.name} (−${item.cost}◇)`);
    refreshBuffBar();
    updateAffordability();
  }

  async function applyItem(item) {
    const {
      showEvent,
      clearActions,
      appendChronicle,
      renderGrid,
      setBusy,
      updateDmStatus,
    } = Game.render;
    const { cellAt, isAdjacent } = Game.utils;

    if (item.id === 'lantern') {
      const fog = state.cells.filter(
        (c) =>
          !c.revealed &&
          isAdjacent(state.playerX, state.playerY, c.x, c.y)
      );
      if (!fog.length) {
        showEvent('🏮', 'Lanterne', 'Rien à éclairer autour de vous.', '', 'Économise ton or la prochaine fois.');
        return false;
      }
      for (const c of fog) {
        c.revealed = true;
        c.type = 'EMPTY';
        c.emoji = '👁️';
        c.title = 'Zone éclairée';
        c.description = 'Repérée à la lanterne — sans danger apparent.';
        c.dm_whisper = 'Je te laisse tricher… un peu.';
        c.eventApplied = true;
      }
      const rescued = Game.api.ensureKeyReachable && Game.api.ensureKeyReachable();
      renderGrid();
      if (rescued) {
        showEvent(
          '🗝️',
          'Lanterne + clé',
          `${fog.length} case(s) éclairée(s) — et une clé brillait sous la brume. Marchez dessus pour la prendre.`,
          '',
          'Tu ne partiras pas sans issue.'
        );
        appendChronicle(`🏮 Lanterne : ${fog.length} case(s). 🗝️ Une clé a été révélée.`);
      } else {
        showEvent('🏮', 'Lanterne', `${fog.length} case(s) adjacente(s) révélée(s).`);
        appendChronicle(`🏮 Lanterne : ${fog.length} case(s) éclairée(s).`);
      }
      clearActions();
      close();
      return true;
    }

    if (item.id === 'sonar') {
      const keyCell = state.cells.find((c) => c.type === 'KEY');
      let msg;
      if (state.keys > 0) {
        msg = 'Vous avez déjà la clé. La sortie vous attend.';
      } else if (!state.keySpawned || !keyCell) {
        msg = 'La clé n’a pas encore été engendrée dans cet étage.';
      } else {
        const dx = keyCell.x - state.playerX;
        const dy = keyCell.y - state.playerY;
        const dirs = [];
        if (dy > 0) dirs.push('nord');
        if (dy < 0) dirs.push('sud');
        if (dx > 0) dirs.push('est');
        if (dx < 0) dirs.push('ouest');
        msg = keyCell.revealed
          ? `La clé est déjà visible (${dirs.join('-') || 'ici'}).`
          : `Le sonar pulse vers le ${dirs.join('-') || 'centre'}.`;
      }
      showEvent('📡', 'Sonar de clé', msg);
      appendChronicle(`📡 ${msg}`);
      clearActions();
      close();
      return true;
    }

    if (item.id === 'reroll') {
      if (state.pendingEvent) {
        close();
        setBusy(true, 'Relance de l’événement…');
        const { fetchGeminiEvent } = Game.api;
        // Ignore bias for a true reroll
        const bias = state.buffs.nextRoomBias;
        state.buffs.nextRoomBias = null;
        const { event, source, online } = await fetchGeminiEvent(state.playerX, state.playerY);
        state.buffs.nextRoomBias = bias;
        setBusy(false);
        updateDmStatus(online);
        const cell = cellAt(state.playerX, state.playerY);
        if (cell) {
          cell.type = event.type;
          cell.emoji = event.emoji;
          cell.title = event.title;
          cell.description = event.description;
          cell.dm_whisper = event.dm_whisper || '';
        }
        Game.logic.presentEvent(event, source);
        appendChronicle('🎲 Charme de relance : l’événement change.');
        return true;
      }
      state.buffs.rerollNextRoom = true;
      showEvent('🎲', 'Charme prêt', 'La prochaine case explorée sera relancée une fois.');
      clearActions();
      close();
      return true;
    }

    if (item.id === 'pact') {
      state.buffs.nextTreasureDouble = true;
      state.buffs.nextTrapAmp = true;
      showEvent('📜', 'Pacte doré', 'Prochain trésor juteux. Prochain piège cruel.');
      clearActions();
      close();
      return true;
    }

    if (item.id === 'audience') {
      close();
      setBusy(true, 'Audience avec le Maître…');
      const { data, source, online } = await Game.api.askDM('NARRATION', {
        action: 'accept',
        title: 'Audience',
        type: 'EMPTY',
        outcome: 'le joueur paie pour un secret sur l’étage',
      });
      setBusy(false);
      updateDmStatus(online);
      showEvent('🗣️', 'Audience', data.line, source, 'Tu as payé pour entendre ça.');
      appendChronicle(`🗣️ ${data.line}`);
      clearActions();
      return true;
    }

    if (item.id === 'smoke') {
      state.buffs.nextFleeFree = true;
      showEvent('💨', 'Poudre de fuite', 'Votre prochaine fuite sera sans dégâts.');
      clearActions();
      close();
      return true;
    }

    if (item.id === 'temper') {
      state.buffs.nextFightHalf = true;
      showEvent('🗡️', 'Lame trempée', 'Au prochain combat, les coups adverses sont amortis.');
      clearActions();
      close();
      return true;
    }

    return false;
  }

  Game.shop = { open, close, render, refreshBuffBar };
})();
