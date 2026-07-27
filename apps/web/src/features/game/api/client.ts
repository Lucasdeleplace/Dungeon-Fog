import type {
  CreateSessionResponse,
  DmKind,
  ExploreRequest,
  GameActionResponse,
  PublicGameState,
  ResolveChoice,
  ShopItemId,
  ShopWishBias,
} from '@dungeon-fog/shared';

/**
 * Local: empty → Vite proxy `/api` → Nest.
 * Production (GitHub Pages): must set VITE_API_URL to the API origin (no trailing /api).
 */
const API_ORIGIN = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';

export const isApiConfigured = Boolean(API_ORIGIN) || import.meta.env.DEV;

const BASE = API_ORIGIN ? `${API_ORIGIN}/api` : '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!isApiConfigured) {
    throw new Error(
      'API non configurée : ajoutez le secret GitHub VITE_API_URL (URL Render, sans /api) puis redéployez Pages.',
    );
  }

  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string | string[] };
    const msg = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    throw new Error(msg || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const gameApi = {
  createSession(): Promise<CreateSessionResponse> {
    return request('/game/session', { method: 'POST', body: '{}' });
  },
  getSession(id: string): Promise<GameActionResponse> {
    return request(`/game/${id}`);
  },
  explore(id: string, body: ExploreRequest): Promise<GameActionResponse> {
    return request(`/game/${id}/explore`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  resolve(
    id: string,
    choice: ResolveChoice,
    riddleChoice?: number,
    forkChoice?: number,
    bargainChoice?: 'accept' | 'refuse',
  ): Promise<GameActionResponse> {
    return request(`/game/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ choice, riddleChoice, forkChoice, bargainChoice }),
    });
  },
  exit(id: string): Promise<GameActionResponse> {
    return request(`/game/${id}/exit`, { method: 'POST', body: '{}' });
  },
  dm(id: string, kind: DmKind, question?: string): Promise<GameActionResponse> {
    return request(`/game/${id}/dm`, {
      method: 'POST',
      body: JSON.stringify({ kind, question }),
    });
  },
  purchase(
    id: string,
    itemId: ShopItemId,
    wishBias?: ShopWishBias,
  ): Promise<GameActionResponse> {
    return request(`/game/${id}/shop`, {
      method: 'POST',
      body: JSON.stringify({ itemId, wishBias }),
    });
  },
};

export type { PublicGameState };
