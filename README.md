# Dungeon Fog

**Descends. Vaincs le Maître. Échappe-toi.**

Dungeon Fog est un **rogue-like narratif en français** : tu explores un donjon case par case dans le brouillard, pendant qu’un **Maître du Donjon** (IA Gemini) invente les pièces, te raille, te soigne parfois… et te pousse vers lui.

Jouer en ligne : [lucasdeleplace.github.io/Dungeon-Fog](https://lucasdeleplace.github.io/Dungeon-Fog/)

---

## L’histoire

Tu es un **prisonnier** du donjon. Le Maître se fait passer pour un guide ironique. À mesure que tu descends, le masque tombe : il ne te fait pas progresser — il te **fait descendre vers son antre**.

Campagne fixe à **8 étages** :

| Acte | Étages | Ce qui se passe |
|------|--------|-----------------|
| Le Guide | 1–3 | Allié moqueur, graines de trahison |
| La Fêlure | **4** | **Mini-boss** — le Premier Reflet (masque du Maître) |
| À découvert | 5–7 | Hostilité ouverte, omens plus cruels |
| L’Antre | **8** | **Boss final** — vaincre le Maître pour t’échapper |

Victoire = épilogue. Défaite = « Le Maître a gagné ».

---

## Comment on joue

1. Grille **5×5** : cases cachées dans le brouillard.
2. Clique une case **adjacente** pour explorer.
3. Résous l’événement (combat, trésor, piège, soin, clé…).
4. Trouve la **clé**, ouvre la **porte** (coin opposé).
5. Sur les étages 4 et 8, la porte lance le **combat de boss** (multi-phases).

Sans clé Gemini côté serveur, la partie continue avec le **Maître Spectral** (narration locale de secours).

### Autour de l’exploration

- **Boutique** — lanternes, relances, poudre de fuite, etc.
- **Défis** du Maître, **énigmes**, **carrefours** narratifs
- **Pacte** de miséricorde si tes PV sont bas
- **Murmures** ambiants, alertes, moqueries à la porte
- Oracle, dés du destin, chat avec le Maître (contre de l’or)

---

## Stack

Monorepo **pnpm** :

```
apps/web          Vite + React + TypeScript (UI)
apps/api          NestJS n-tier (HTTP → application → domain → infra)
packages/shared   Types & constantes partagés
legacy/           Ancien prototype HTML/JS (référence uniquement)
```

- La **logique de jeu** vit dans `apps/api/src/domain`.
- Le front **n’applique pas** les règles : il appelle l’API.
- Gemini (clé serveur uniquement) génère thèmes, salles, répliques, boss, épilogue.

---

## Démarrage local

**Prérequis :** Node.js ≥ 20, pnpm 9 (`corepack enable`).

```bash
pnpm install
cp apps/api/.env.example apps/api/.env   # GEMINI_API_KEY optionnel
pnpm dev                                 # API :3000 + Web :5173
```

| Service | URL |
|---------|-----|
| Jeu | http://localhost:5173 |
| API | http://localhost:3000/api |
| Health | http://localhost:3000/api/health |

Scripts utiles : `pnpm dev:api`, `pnpm dev:web`, `pnpm build`.

---

## Déploiement

- **Front** → GitHub Pages (Actions)
- **API** → Render (ou équivalent), jamais la clé Gemini dans le front

### API (Render)

1. Web Service branché sur ce repo (`render.yaml` / Docker).
2. Variables :
   - `GEMINI_API_KEY`
   - `CORS_ORIGINS` = URLs Pages (ex. `https://lucasdeleplace.github.io,https://lucasdeleplace.github.io/Dungeon-Fog`)
3. Healthcheck : `GET /api/health`

### Front (GitHub Pages)

1. Settings → Pages → Source : **GitHub Actions**
2. Secret Actions `VITE_API_URL` = origine API **sans** `/api`  
   (ex. `https://dungeon-fog.onrender.com`)
3. Push sur `main` → workflow `deploy-pages.yml` publie `apps/web/dist`

> Sur le plan gratuit Render, l’API s’endort : le premier appel peut prendre 30–60 s.

---

## Branches

| Branche | Rôle |
|---------|------|
| `main` | Production (Pages + déploiement API) |
| `develop` | Intégration des features validées |
| `feature/*` / `hotfix/*` | Travail en cours |

---

## Licence / contexte

Projet personnel / défi de prog — monorepo refactorisé depuis un prototype front-only (`legacy/`).
