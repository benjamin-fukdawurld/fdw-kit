# Journal de bord

Ce qui a été fait, la date la plus récente en haut. Ce qui reste : [roadmap.md](roadmap.md).

## 29 décembre 2026

- Le dépôt est créé : `pipeline` vient de `fdw-dnd5/kit/pipeline`, avec ses modifications non commitées ; son historique reste dans `fdw-dnd5`.
- L'espace de travail (Nx, TypeScript, ESLint, Prettier, Vitest), la couverture, le CI et la documentation Starlight (guides, un tutoriel, la référence d'API) sont en place.
- `pipeline` : `run` libère toujours son contexte. Après une erreur, ou un premier passage sans middleware, tout `run` suivant levait « Pipeline is already running ». `abort()` pendant un `run` ne fait plus planter celui-ci.
- `pipeline` : `defineOrders`, `before`, `after`, les erreurs et les types sont exportés ; sans eux, aucun `order` ne pouvait être construit hors du package.
