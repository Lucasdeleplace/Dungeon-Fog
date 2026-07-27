import { useState } from 'react';
import type { ShopItemId, ShopWishBias } from '@dungeon-fog/shared';
import { GameGrid } from './components/GameGrid';
import { MasterPanel } from './components/MasterPanel';
import { ShopScreen } from './components/ShopScreen';
import { BuffBar } from './components/BuffBar';
import { isApiConfigured } from './api/client';
import { useGameSession } from './useGameSession';
import { useAmbientWhispers } from './useAmbientWhispers';

export function GameApp() {
  const {
    state,
    loading,
    error,
    shopMessage,
    setShopMessage,
    start,
    explore,
    resolve,
    dm,
    purchase,
    setState,
  } = useGameSession();
  const [shopOpen, setShopOpen] = useState(false);

  useAmbientWhispers(state, {
    paused: loading || shopOpen,
    onState: setState,
  });

  if (!state) {
    return (
      <div id="start-screen">
        <div className="start-card">
          <h1>
            Dungeon <span>Fog</span>
          </h1>
          <p className="lead">
            Descends. Vaincs le Maître. Échappe-toi.
          </p>
          <p className="hint">
            Campagne à 8 étages — le Maître te guide pour mieux te briser.
            Mini-boss à l’étage 4, confrontation finale à l’étage 8.
          </p>
          <p className="hint">
            Sans clé Gemini côté serveur, la partie continue avec le Maître Spectral.
          </p>
          {!isApiConfigured ? (
            <p className="hint" style={{ color: '#f0a0a0' }}>
              L’API n’est pas branchée. Sur GitHub : secret Actions{' '}
              <code>VITE_API_URL</code> = URL de ton API (Render), puis redéploie Pages.
            </p>
          ) : null}
          {error ? <p className="hint" style={{ color: '#f0a0a0' }}>{error}</p> : null}
          <button
            id="btn-start"
            type="button"
            disabled={loading || !isApiConfigured}
            onClick={() => start()}
          >
            {loading ? 'Le Maître invente…' : 'Commencer l’exploration'}
          </button>
        </div>
      </div>
    );
  }

  const pct = (state.hp / state.maxHp) * 100;

  const buy = async (itemId: ShopItemId, wishBias?: ShopWishBias) => {
    try {
      await purchase(itemId, wishBias);
      setShopOpen(false);
    } catch {
      /* error déjà dans le hook */
    }
  };

  return (
    <div id="app" className="is-live">
      {state.victory ? (
        <div id="victory-screen" className="is-open">
          <div style={{ textAlign: 'center' }}>
            <h2>Victoire</h2>
            <p className="victory-legend">« {state.legendTitle || 'Briseur de Maîtres'} »</p>
            <p>{state.endingText || 'Le donjon s’ouvre. Tu es libre.'}</p>
            <button id="btn-restart-victory" type="button" onClick={() => start()}>
              Recommencer
            </button>
          </div>
        </div>
      ) : null}

      {state.gameOver && !state.victory ? (
        <div id="gameover-screen" className="is-open">
          <div style={{ textAlign: 'center' }}>
            <h2>Vous êtes mort</h2>
            <p>{state.chronicle[0] || 'Vos PV sont tombés à zéro…'}</p>
            <p className="hint">Le Maître a gagné.</p>
            <button id="btn-restart" type="button" onClick={() => start()}>
              Recommencer
            </button>
          </div>
        </div>
      ) : null}

      <ShopScreen
        open={shopOpen}
        gold={state.gold}
        loading={loading}
        onClose={() => setShopOpen(false)}
        onBuy={buy}
      />

      <header className="topbar">
        <div>
          <div className="brand">
            Dungeon <em>Fog</em>
          </div>
          <span id="floor-label">
            Étage {state.floor} / {state.campaignFloors || 8}
            {state.floorTheme ? ` · ${state.floorTheme}` : ''}
          </span>
          <span className={`act-chip act-${state.campaignArc || 'guide'}`}>
            {state.storyTitle || 'Campagne'}
          </span>
        </div>
        <div className="stats" id="hp-block">
          <div className="hp-box">
            <div className="row">
              <span>Vitalité</span>
              <span id="hp-text">
                {state.hp}/{state.maxHp}
              </span>
            </div>
            <div className="hp-track">
              <div id="hp-bar" className="hp-bar-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
          <div id="gold-stat" className="stat">
            ◇ <b id="gold-text">{state.gold}</b>
          </div>
          <div id="key-stat" className="stat">
            🔑 <b id="key-text">{state.keys}</b>
          </div>
          <div id="armor-stat" className="stat">
            ⛨ <b id="armor-text">{state.armor}</b>
          </div>
        </div>
      </header>

      <div className="board">
        <section className="map-col" aria-label="Carte du donjon">
          <div id="grid-wrap">
            <GameGrid
              state={state}
              disabled={loading || !!state.pendingEvent || state.gameOver || state.victory}
              onCell={(x, y) => explore(x, y)}
            />
            {loading ? (
              <div id="loading-overlay" className="loading-veil is-on">
                <div className="spinner" />
                <p id="loading-text">Le Maître invente…</p>
              </div>
            ) : null}
          </div>
          <BuffBar buffs={state.buffs} />
          <p className="map-hint">
            Cliquez une case <strong>dorée</strong> pour avancer · 🚪 en haut à droite
          </p>
          {shopMessage ? (
            <p className="map-hint" style={{ color: 'var(--lantern)' }}>
              {shopMessage}{' '}
              <button type="button" className="btn-ghost" onClick={() => setShopMessage(null)}>
                OK
              </button>
            </p>
          ) : null}
          {error ? <p className="map-hint" style={{ color: '#f0a0a0' }}>{error}</p> : null}
        </section>

        <MasterPanel
          state={state}
          loading={loading}
          onResolve={(c, riddleChoice, forkChoice, bargainChoice) =>
            resolve(c, riddleChoice, forkChoice, bargainChoice)
          }
          onDm={(kind, q) => dm(kind, q)}
          onOpenShop={() => {
            setShopMessage(null);
            setShopOpen(true);
          }}
          onRestart={() => start()}
        />
      </div>

      <footer className="foot">
        <span>API NestJS n-tier · UI React · Gemini côté serveur</span>
      </footer>
    </div>
  );
}
