import { FormEvent, useState } from 'react';
import type { PublicGameState, ResolveChoice } from '@dungeon-fog/shared';

interface Props {
  state: PublicGameState;
  loading: boolean;
  onResolve: (c: ResolveChoice) => void;
  onDm: (kind: 'HINT' | 'CHAT' | 'FATE', question?: string) => void;
  onOpenShop: () => void;
  onRestart: () => void;
}

export function MasterPanel({
  state,
  loading,
  onResolve,
  onDm,
  onOpenShop,
  onRestart,
}: Props) {
  const [chat, setChat] = useState('');
  const pending = state.pendingEvent;

  const submitChat = (e: FormEvent) => {
    e.preventDefault();
    if (!chat.trim()) return;
    onDm('CHAT', chat.trim());
    setChat('');
  };

  const moodLabel =
    state.dmMood === 'fascinated'
      ? 'Fasciné'
      : state.dmMood === 'cruel'
        ? 'Cruel'
        : state.dmMood === 'annoyed'
          ? 'Agacé'
          : 'Neutre';

  return (
    <aside className="ai-col" aria-label="Maître du Donjon">
      <div className="ai-head">
        <div className="ai-avatar" aria-hidden="true">
          🎭
        </div>
        <div>
          <h2>Maître du Donjon</h2>
          <p id="dm-status">{state.lastSource || 'En ligne'}</p>
          <div className={`dm-mood-chip mood-${state.dmMood}`}>
            <span>🎭</span> <b>{moodLabel}</b>
          </div>
        </div>
      </div>

      {state.legendTitle ? (
        <div className="legend-chip">
          <span className="legend-label">Légende</span>
          <span className="legend-text">{state.legendTitle}</span>
        </div>
      ) : null}

      <p id="dm-theme">
        {state.floorEmoji} {state.floorTheme || 'Préparation…'}
      </p>

      {state.omen && !state.omen.done ? (
        <div className="omen-banner">
          <span className="omen-label">Présage</span>
          <span className="omen-text">{state.omen.text}</span>
        </div>
      ) : null}

      <div className="speech">
        <div id="event-panel" className="log-enter">
          <div id="event-emoji">{pending?.emoji || state.floorEmoji || '🧙‍♂️'}</div>
          <div>
            <h3 id="event-title">{pending?.title || 'Exploration'}</h3>
            <p id="event-desc">
              {pending?.description ||
                state.floorMood ||
                'Le brouillard s’étend devant vous…'}
            </p>
            {pending?.dmWhisper ? (
              <p id="dm-whisper">{pending.dmWhisper}</p>
            ) : null}
            <p id="source-badge">{state.lastSource}</p>
          </div>
        </div>
      </div>

      <div className="actions-zone">
        {pending ? (
          <div id="action-buttons">
            {pending.type === 'MONSTER' ? (
              <>
                <button
                  type="button"
                  className="btn-action btn-fight"
                  disabled={loading}
                  onClick={() => onResolve('fight')}
                >
                  Combattre
                </button>
                <button
                  type="button"
                  className="btn-action btn-ghost"
                  disabled={loading}
                  onClick={() => onResolve('flee')}
                >
                  Fuir
                </button>
              </>
            ) : pending.type === 'TREASURE' ? (
              <button
                type="button"
                className="btn-action btn-loot"
                disabled={loading}
                onClick={() => onResolve('open')}
              >
                Ouvrir
              </button>
            ) : pending.type === 'KEY' ? (
              <button
                type="button"
                className="btn-action btn-key"
                disabled={loading}
                onClick={() => onResolve('accept')}
              >
                Prendre la clé
              </button>
            ) : (
              <button
                type="button"
                className="btn-action btn-continue"
                disabled={loading}
                onClick={() => onResolve('accept')}
              >
                Continuer
              </button>
            )}
          </div>
        ) : (
          <p id="actions-idle">Explorez une case allumée sur la carte →</p>
        )}
      </div>

      <div className="ai-tools">
        <button
          type="button"
          className="btn-shop"
          disabled={loading || state.gameOver}
          onClick={onOpenShop}
        >
          Boutique
        </button>
        <button
          type="button"
          id="btn-oracle"
          disabled={loading || state.oracleUsedThisFloor || state.gold < 8}
          onClick={() => onDm('HINT')}
        >
          Oracle (8◇)
        </button>
        <button
          type="button"
          className="btn-fate"
          disabled={loading || state.gold < 4}
          onClick={() => onDm('FATE')}
        >
          Dés (4◇)
        </button>
      </div>

      <form className="dm-chat" onSubmit={submitChat}>
        <input
          value={chat}
          onChange={(e) => setChat(e.target.value)}
          maxLength={160}
          placeholder="Parler au Maître…"
          disabled={loading || state.gold < 2}
        />
        <button type="submit" id="btn-dm-chat" disabled={loading || state.gold < 2}>
          Dire (2◇)
        </button>
      </form>

      <div className="chronicle-wrap">
        <h3>Chronique du Maître</h3>
        <div id="dm-chronicle">
          {state.chronicle.map((line, i) => (
            <div key={`${i}-${line.slice(0, 12)}`} className="dm-log-line">
              {line}
            </div>
          ))}
        </div>
      </div>

      {state.gameOver ? (
        <button type="button" className="btn-action btn-primary" onClick={onRestart}>
          Recommencer
        </button>
      ) : null}
    </aside>
  );
}
