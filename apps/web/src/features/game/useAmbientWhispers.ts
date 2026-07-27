import { useEffect, useRef } from 'react';
import { WHISPER_MAX_MS, WHISPER_MIN_MS, type PublicGameState } from '@dungeon-fog/shared';
import { gameApi } from './api/client';

/**
 * Murmures ambiants : timer client 25–40 s, appel WHISPER sans overlay loading.
 */
export function useAmbientWhispers(
  state: PublicGameState | null,
  opts: { paused: boolean; onState: (s: PublicGameState) => void },
): void {
  const pausedRef = useRef(opts.paused);
  const onStateRef = useRef(opts.onState);
  pausedRef.current = opts.paused;
  onStateRef.current = opts.onState;

  const sessionId = state?.id ?? null;
  const gameOver = state?.gameOver || state?.victory || !state;

  useEffect(() => {
    if (!sessionId || gameOver) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const schedule = () => {
      const span = WHISPER_MAX_MS - WHISPER_MIN_MS;
      const delay = WHISPER_MIN_MS + Math.floor(Math.random() * span);
      timer = setTimeout(run, delay);
    };

    const run = async () => {
      timer = null;
      if (cancelled) return;
      if (!pausedRef.current) {
        try {
          const res = await gameApi.dm(sessionId, 'WHISPER');
          if (!cancelled) onStateRef.current(res.state);
        } catch {
          /* ignore network / busy */
        }
      }
      if (!cancelled) schedule();
    };

    schedule();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [sessionId, gameOver]);
}
