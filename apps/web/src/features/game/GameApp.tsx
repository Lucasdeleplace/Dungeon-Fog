import { GameGrid } from './components/GameGrid';
import { MasterPanel } from './components/MasterPanel';
import { isApiConfigured } from './api/client';
import { useGameSession } from './useGameSession';

export function GameApp() {
  const { state, loading, error, start, explore, resolve, dm } = useGameSession();

  if (!state) {
    return (
      <div id="start-screen">
        <div className="start-card">
          <h1>
            Dungeon <span>Fog</span>
          </h1>
          <p className="lead">
            Le Maître IA invente chaque étage, commente vos pas et juge vos choix.
            Explorez la grille, trouvez la clé, sortez vivant.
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

  return (
    <div id="app" className="is-live">
      {state.gameOver ? (
        <div id="gameover-screen" className="is-open">
          <div style={{ textAlign: 'center' }}>
            <h2>Vous êtes mort</h2>
            <p>{state.chronicle[0] || 'Vos PV sont tombés à zéro…'}</p>
            <button id="btn-restart" type="button" onClick={() => start()}>
              Recommencer
            </button>
          </div>
        </div>
      ) : null}

      <header className="topbar">
        <div>
          <div className="brand">
            Dungeon <em>Fog</em>
          </div>
          <span id="floor-label">
            Étage {state.floor}
            {state.floorTheme ? ` · ${state.floorTheme}` : ''}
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
              disabled={loading || !!state.pendingEvent || state.gameOver}
              onCell={(x, y) => explore(x, y)}
            />
            {loading ? (
              <div id="loading-overlay" className="loading-veil is-on">
                <div className="spinner" />
                <p id="loading-text">Le Maître invente…</p>
              </div>
            ) : null}
          </div>
          <p className="map-hint">
            Cliquez une case <strong>dorée</strong> pour avancer · 🚪 en haut à droite
          </p>
          {error ? <p className="map-hint" style={{ color: '#f0a0a0' }}>{error}</p> : null}
        </section>

        <MasterPanel
          state={state}
          loading={loading}
          onResolve={(c) => resolve(c)}
          onDm={(kind, q) => dm(kind, q)}
          onRestart={() => start()}
        />
      </div>

      <footer className="foot">
        <span>API NestJS n-tier · UI React · Gemini côté serveur</span>
      </footer>
    </div>
  );
}
