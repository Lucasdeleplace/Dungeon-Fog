# Dungeon Fog

Rogue-like narratif piloté par IA (Gemini), refactorisé en **monorepo n-tier** scalable.

## Structure

```
apps/web          → Vite + React + TypeScript (présentation UI)
apps/api          → NestJS n-tier (presentation / application / domain / infrastructure)
packages/shared   → Types & constantes partagés
legacy/           → Ancien prototype HTML/JS (référence, ne pas étendre)
.cursor/rules/    → Règles Cursor du projet
```

## Prérequis

- Node.js ≥ 20
- pnpm 9 (`corepack enable`)

## Démarrage local

```bash
pnpm install
cp apps/api/.env.example apps/api/.env   # renseigner GEMINI_API_KEY (optionnel)
pnpm dev                                  # API :3000 + Web :5173
```

- Web : http://localhost:5173  
- API : http://localhost:3000/api  

Sans clé Gemini, le **Maître Spectral** (fallback local) assure la narration.

## Architecture

Les règles de jeu vivent dans `apps/api/src/domain`.  
Les controllers Nest ne font que HTTP → use cases.  
Le front n’applique pas la logique métier : il appelle l’API.

## Mise en prod (GitHub Pages + API)

GitHub Pages = **front uniquement**. L’API Nest doit vivre ailleurs (Render recommandé, gratuit).

### 1. API sur Render

1. Pousse le repo sur GitHub.
2. Sur [render.com](https://render.com) → **New → Web Service** → branche ce repo (Docker / `render.yaml`).
3. Variables d’environnement :
   - `GEMINI_API_KEY` = ta clé
   - `CORS_ORIGINS` = `https://TON_USER.github.io,https://TON_USER.github.io/NOM_DU_REPO`
4. Note l’URL publique, ex. `https://dungeon-fog-api.onrender.com`.

Healthcheck : `GET /api/health`.

### 2. Front sur GitHub Pages

1. Repo GitHub → **Settings → Pages → Source : GitHub Actions**.
2. Secret du repo (**Settings → Secrets and variables → Actions**) :
   - `VITE_API_URL` = URL Render **sans** `/api` (ex. `https://dungeon-fog-api.onrender.com`)
3. Push sur `main` : le workflow `.github/workflows/deploy-pages.yml` build et publie `apps/web/dist`.
4. Jeu : `https://TON_USER.github.io/NOM_DU_REPO/`

Le workflow fixe automatiquement `VITE_BASE_PATH=/NOM_DU_REPO/`.

### 3. Checklist

| Élément | Où |
|--------|-----|
| Clé Gemini | Render `GEMINI_API_KEY` (jamais dans le front) |
| CORS | Render `CORS_ORIGINS` avec ton URL Pages |
| URL API | Secret GitHub `VITE_API_URL` |
| Pages | Source = Actions |

> Astuce Render free : le service s’endort après inactivité ; le premier chargement peut prendre ~30–60 s.
