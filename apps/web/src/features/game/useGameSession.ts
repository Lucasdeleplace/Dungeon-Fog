import { useCallback, useState } from 'react';
import type { DmKind, PublicGameState, ResolveChoice } from '@dungeon-fog/shared';
import { gameApi } from './api/client';

export function useGameSession() {
  const [state, setState] = useState<PublicGameState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (fn: () => Promise<{ state: PublicGameState }>) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fn();
      setState(res.state);
      return res.state;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
      throw e;
    } finally {
      setLoading(false);
    }
  }, []);

  const start = useCallback(() => run(() => gameApi.createSession()), [run]);

  const explore = useCallback(
    (x: number, y: number) => {
      if (!state) return Promise.reject();
      return run(() => gameApi.explore(state.id, { x, y }));
    },
    [run, state],
  );

  const resolve = useCallback(
    (choice: ResolveChoice) => {
      if (!state) return Promise.reject();
      return run(() => gameApi.resolve(state.id, choice));
    },
    [run, state],
  );

  const exit = useCallback(() => {
    if (!state) return Promise.reject();
    return run(() => gameApi.exit(state.id));
  }, [run, state]);

  const dm = useCallback(
    (kind: DmKind, question?: string) => {
      if (!state) return Promise.reject();
      return run(() => gameApi.dm(state.id, kind, question));
    },
    [run, state],
  );

  return { state, loading, error, start, explore, resolve, exit, dm, setState };
}
