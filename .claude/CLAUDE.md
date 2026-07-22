# Project Rules — Poplist

- Never use `rm` to delete files or directories. Always use `trash` instead, to allow recovery in case of mistakes.

## ⛔ Base de données : ne JAMAIS toucher la DB de dev

**Tu ne dois JAMAIS créer, modifier ou supprimer de données dans la base de dev
locale (`poplist-db`), sous aucun prétexte.** Toute exécution susceptible
d'écrire (tests, scripts, requêtes de vérification, serveurs que tu lances)
doit passer par la base de TEST :
`postgresql://samuel:@localhost:5432/poplist-db-test`.

Concrètement :
- Backend pour tester : `npm run test:server` (charge `.env.test` → port 4005 +
  DB de test), JAMAIS `tsx src/index.ts`/`npm run dev` si des écritures sont
  possibles.
- E2E : laisser Playwright lancer sa stack. ⚠️ Piège vécu : un serveur front
  résiduel sur 3005 lancé sans l'env de test proxie `/api` vers le backend DEV
  (3456) et `reuseExistingServer` le réutilise → les tests écrivent dans la DB
  de dev. Un garde-fou (`frontend/e2e/global-setup.ts`) fait échouer le run si
  le proxy n'atteint pas le backend de test ; s'il échoue : tuer les ports
  3005/4005 et relancer.
- Lire la DB de dev (SELECT) pour du debug est toléré ; écrire, jamais.

## Stack

- **Frontend** : TanStack Start (React en SSR via **Vite 8 + Nitro 3**). Ce n'est plus Next.js. Point d'entrée config : `frontend/vite.config.ts`. Dev : `vite dev` (port 3001).
- **Backend** : Hono (Node).
- **Monorepo** : npm workspaces + Turborepo, types partagés via `@poplist/shared` (cf. section dédiée plus bas).
- **Mobile** : app Expo/React Native dans `mobile/` (source d'inspiration pour certaines logiques UI, ex. le picker d'années de la page Explore).

# Avant de valider une feature

- Vérifie toujours que le build TypeScript passe : depuis `frontend/`, `npm run typecheck` (= `tsc --noEmit -p tsconfig.json`).

## Tu ne dois jamais commit

- Tu ne dois jamais tenter de commit ou push la seul personne qui fait ça c'est moi
- la seul commande git que tu peux utiliser c'est git history pour voir l'historique des modifications d'un fichier pour le debug

## Erreurs d'hydratation (TanStack Start / React SSR)

Pour toute erreur `Hydration failed because the server rendered HTML didn't match the client`, suivre le protocole du skill `.claude/skills/hydration-diagnosis/SKILL.md` : lire le diff AVANT de toucher au code, distinguer cache SSR obsolète vs vrai bug.

On n'est plus sur Next.js : il n'y a pas de dossier `.next`. Les caches/artefacts à purger avant un refactor sont ceux de Vite/Nitro : `trash frontend/node_modules/.vite frontend/.nitro frontend/.output` (puis relancer `vite dev`).

Rappel patterns SSR-safe : pas de `window`/`localStorage`/`Date.now()`/`Math.random()` dans le rendu ; gate le contenu dépendant du client derrière un état monté (`useIsMounted`) ou un toggle CSS (`max-[749px]:` / `min-[750px]:`). Pour le responsive modale↔drawer, `useIsMobile()` est SSR-safe (false au 1er rendu, maj au montage) car les modales ne montent qu'à l'ouverture.

## Types API partagés (`@poplist/shared`)

Le repo utilise un workspace npm `@poplist/shared` qui définit les types partagés entre backend et frontend.

**Structure** :
- `shared/src/entities/` : types des entités du domaine (User, Watchlist, WatchlistItem, Platform, etc.)
- `shared/src/api/` : contracts Request/Response par endpoint, namespaced (`AuthAPI`, `WatchlistsAPI`, etc.)

**Côté backend** : importer les types depuis `@poplist/shared` et utiliser `satisfies XxxResponse` sur les `c.json(...)` pour garantir la conformité contractuelle.

**Côté frontend** : SDK manuel dans `frontend/src/api/` (modules `auth`, `users`, `watchlists`, `tmdb`) qui utilise `apiFetch<T>` (throw on error). Les composants importent `import { watchlists as watchlistsApi, type Watchlist } from '@/api'`.

**Convention de nommage** : pour éviter le shadowing avec les variables locales (`const watchlists = ...`), aliaser à l'import : `watchlists as watchlistsApi`, `users as usersApi`, etc.

**Quand ajouter ou modifier une route backend** :
1. Définir le type Request/Response dans `shared/src/api/<domain>.ts`
2. Implémenter le handler backend en typant le retour avec `satisfies XxxResponse`
3. Ajouter la méthode dans le SDK frontend correspondant (`frontend/src/api/<domain>.ts`)
4. Si la route est consommée par mobile uniquement, pas besoin de l'ajouter au SDK frontend
