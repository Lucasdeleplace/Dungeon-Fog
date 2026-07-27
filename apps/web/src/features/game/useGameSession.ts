import { useCallback, useState } from 'react';
import type {
  DmKind,
  PublicGameState,
  ResolveChoice,
  ShopItemId,
  ShopWishBias,
} from '@dungeon-fog/shared';
import { gameApi } from './api/client';

export function useGameSession() {
  const [state, setState] = useState<PublicGameState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shopMessage, setShopMessage] = useState<string | null>(null);

  const run = useCallback(async (fn: () => Promise<{ state: PublicGameState; message?: string }>) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fn();
      setState(res.state);
      if (res.message) setShopMessage(res.message);
      return res;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
      throw e;
    } finally {
      setLoading(false);
    }
  }, []);

  const start = useCallback(() => {
    setShopMessage(null);
    return run(() => gameApi.createSession());
  }, [run]);

  const explore = useCallback(
    (x: number, y: number) => {
      if (!state) return Promise.reject();
      return run(() => gameApi.explore(state.id, { x, y }));
    },
    [run, state],
  );

  const resolve = useCallback(
    (
      choice: ResolveChoice,
      riddleChoice?: number,
      forkChoice?: number,
      bargainChoice?: 'accept' | 'refuse',
    ) => {
      if (!state) return Promise.reject();
      return run(() =>
        gameApi.resolve(state.id, choice, riddleChoice, forkChoice, bargainChoice),
      );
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

  const purchase = useCallback(
    (itemId: ShopItemId, wishBias?: ShopWishBias) => {
      if (!state) return Promise.reject();
      return run(() => gameApi.purchase(state.id, itemId, wishBias));
    },
    [run, state],
  );

  return {
    state,
    loading,
    error,
    shopMessage,
    setShopMessage,
    start,
    explore,
    resolve,
    exit,
    dm,
    purchase,
    setState,
  };
}
