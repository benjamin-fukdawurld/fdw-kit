---
title: Démarrer
description: Cloner le dépôt, construire les packages, lancer les vérifications.
sidebar:
  order: 1
---

Les packages ne sont pas encore sur npm : on travaille depuis le dépôt, avec
Node 24.

```sh
git clone https://github.com/benjamin-fukdawurld/fdw-kit.git
cd fdw-kit
npm ci
npm run build
```

## Les commandes du quotidien

| Commande                  | Ce qu'elle fait                                       |
| ------------------------- | ----------------------------------------------------- |
| `npm test`                | Lance les tests unitaires                             |
| `npm run coverage`        | Lance les tests unitaires, puis affiche la couverture |
| `npm run coverage:update` | Écrit ce tableau dans `specs/qa/test-plan.md`         |
| `npm run docs`            | Sert cette documentation                              |
| `npm run ci`              | Lance tout ce que le CI vérifie                       |

## Ajouter un package

Le créer sous `packages/<nom>`, sur le modèle de `packages/pipeline`, et
l'ajouter aux références du `tsconfig.json` racine. Son `vitest.config.mts`
utilise `coverage(import.meta.dirname)` : il entre donc de lui-même dans le
tableau de couverture. Ajouter son `src/index.ts` aux `entryPoints` de
`apps/docs/astro.config.mjs` pour obtenir sa référence d'API.
