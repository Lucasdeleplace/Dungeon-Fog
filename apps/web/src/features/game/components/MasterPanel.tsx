import { FormEvent, useEffect, useState } from 'react';
import type { ChallengeState, PublicGameState, ResolveChoice } from '@dungeon-fog/shared';

interface Props {
  state: PublicGameState;
  loading: boolean;
  onResolve: (
    c: ResolveChoice,
    riddleChoice?: number,
    forkChoice?: number,
    bargainChoice?: 'accept' | 'refuse',
  ) => void;
  onDm: (kind: 'HINT' | 'CHAT' | 'FATE' | 'CHALLENGE' | 'RIDDLE', question?: string) => void;
  onOpenShop: () => void;
  onRestart: () => void;
}

function challengeProgress(c: ChallengeState): string {
  if (c.goal === 'explore_3') return `${Math.min(c.progress, 3)}/3 cases`;
  if (c.goal === 'fight_1') return c.progress >= 1 ? '1/1 combat' : '0/1 combat';
  return `Sans fuir (${c.progress} action${c.progress > 1 ? 's' : ''})`;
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
  const [avatarPulse, setAvatarPulse] = useState(false);
  const pending = state.pendingEvent;
  const challenge =
    state.challenge && !state.challenge.done && !state.challenge.failed
      ? state.challenge
      : null;

  useEffect(() => {
    if (!state.lastWhisper) return;
    setAvatarPulse(false);
    const id = requestAnimationFrame(() => setAvatarPulse(true));
    const clear = window.setTimeout(() => setAvatarPulse(false), 900);
    return () => {
      cancelAnimationFrame(id);
      clearTimeout(clear);
    };
  }, [state.lastWhisper]);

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

  const whisperText = pending?.dmWhisper || (!pending ? state.lastWhisper : null);

  return (
    <aside className="ai-col" aria-label="Maître du Donjon">
      <div className="ai-head">
        <div
          className={`ai-avatar${avatarPulse ? ' is-whisper' : ''}`}
          aria-hidden="true"
        >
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

      {state.storyBeat ? (
        <div className="story-banner">
          <span className="story-label">{state.storyTitle || 'Histoire'}</span>
          <span className="story-text">{state.storyBeat}</span>
        </div>
      ) : null}

      {state.omen && !state.omen.done ? (
        <div className="omen-banner">
          <span className="omen-label">Présage</span>
          <span className="omen-text">{state.omen.text}</span>
        </div>
      ) : null}

      {challenge ? (
        <div className="challenge-banner">
          <span className="challenge-label">Défi</span>
          <span className="challenge-text">
            {challenge.title} — {challengeProgress(challenge)}
          </span>
          <span className="challenge-reward">+{challenge.rewardGold}◇</span>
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
            {whisperText ? <p id="dm-whisper">{whisperText}</p> : null}
            <p id="source-badge">{state.lastSource}</p>
          </div>
        </div>
      </div>

      <div className="actions-zone">
        {pending ? (
          <div id="action-buttons">
            {pending.type === 'BARGAIN' ? (
              <>
                {pending.bargainCost && state.gold >= pending.bargainCost ? (
                  <button
                    type="button"
                    className="btn-action btn-loot"
                    disabled={loading}
                    onClick={() => onResolve('accept', undefined, undefined, 'accept')}
                  >
                    Payer {pending.bargainCost}◇
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn-action btn-ghost"
                  disabled={loading}
                  onClick={() => onResolve('accept', undefined, undefined, 'refuse')}
                >
                  Refuser
                </button>
              </>
            ) : pending.type === 'FORK' ? (
              (pending.forkChoices || []).map((label, idx) => (
                <button
                  key={`${idx}-${label}`}
                  type="button"
                  className={`btn-action ${idx === 0 ? 'btn-continue' : 'btn-loot'}`}
                  disabled={loading}
                  onClick={() => onResolve('accept', undefined, idx)}
                >
                  {label}
                </button>
              ))
            ) : pending.type === 'RIDDLE' ? (
              (pending.riddleChoices || []).map((label, idx) => (
                <button
                  key={`${idx}-${label}`}
                  type="button"
                  className="btn-action btn-continue"
                  disabled={loading}
                  onClick={() => onResolve('accept', idx)}
                >
                  {label}
                </button>
              ))
            ) : pending.type === 'MONSTER' ||
              pending.type === 'MINIBOSS' ||
              pending.type === 'BOSS' ? (
              <>
                {state.boss ? (
                  <div className="boss-bar-wrap">
                    <div className="boss-bar-label">
                      {state.boss.emoji} {state.boss.title} — phase {state.boss.phase}/
                      {state.boss.maxPhases}
                    </div>
                    <div className="boss-hp-track">
                      <div
                        className="boss-hp-fill"
                        style={{
                          width: `${Math.max(0, (state.boss.hp / state.boss.maxHp) * 100)}%`,
                        }}
                      />
                    </div>
                    <div className="boss-hp-text">
                      {state.boss.hp}/{state.boss.maxHp} PV
                    </div>
                  </div>
                ) : null}
                <button
                  type="button"
                  className="btn-action btn-fight"
                  disabled={loading}
                  onClick={() => onResolve('fight')}
                >
                  Combattre
                </button>
                {pending.type === 'BOSS' || (state.boss && !state.boss.canFlee) ? null : (
                  <button
                    type="button"
                    className="btn-action btn-ghost"
                    disabled={loading}
                    onClick={() => onResolve('flee')}
                  >
                    Fuir
                  </button>
                )}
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
          disabled={loading || state.gameOver || state.victory}
          onClick={onOpenShop}
        >
          Boutique
        </button>
        <button
          type="button"
          className="btn-challenge"
          disabled={loading || state.gameOver || state.victory || !!pending}
          onClick={() => onDm('CHALLENGE')}
        >
          Défi
        </button>
        <button
          type="button"
          className="btn-riddle"
          disabled={
            loading ||
            state.gameOver ||
            state.victory ||
            !!pending ||
            state.riddleUsedThisFloor ||
            state.gold < 5
          }
          onClick={() => onDm('RIDDLE')}
        >
          Énigme (5◇)
        </button>
        <button
          type="button"
          id="btn-oracle"
          disabled={
            loading ||
            state.gameOver ||
            state.victory ||
            state.oracleUsedThisFloor ||
            state.gold < 8
          }
          onClick={() => onDm('HINT')}
        >
          Oracle (8◇)
        </button>
        <button
          type="button"
          className="btn-fate"
          disabled={loading || state.gameOver || state.victory || state.gold < 4}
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
          disabled={loading || state.gameOver || state.victory || state.gold < 2}
        />
        <button
          type="submit"
          id="btn-dm-chat"
          disabled={loading || state.gameOver || state.victory || state.gold < 2}
        >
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

      {state.gameOver || state.victory ? (
        <button type="button" className="btn-action btn-primary" onClick={onRestart}>
          Recommencer
        </button>
      ) : null}
    </aside>
  );
}
