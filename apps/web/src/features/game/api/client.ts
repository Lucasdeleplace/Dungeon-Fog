import type {
  CreateSessionResponse,
  DmKind,
  ExploreRequest,
  GameActionResponse,
  PublicGameState,
  ResolveChoice,
} from '@dungeon-fog/shared';

/** En prod (GitHub Pages) : VITE_API_URL = URL publique de l'API (sans /api). En local : proxy Vite. */
const API_ORIGIN = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';
const BASE = API_ORIGIN ? `${API_ORIGIN}/api` : '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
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
  resolve(id: string, choice: ResolveChoice): Promise<GameActionResponse> {
    return request(`/game/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ choice }),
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
};

export type { PublicGameState };
