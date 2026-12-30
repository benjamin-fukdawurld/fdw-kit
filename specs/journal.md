# Journal de bord

Ce qui a été fait, la date la plus récente en haut. Ce qui reste : [roadmap.md](roadmap.md).

## 29 décembre 2026

- **Lot 3, la publication de la documentation** : [en ligne](https://benjamin-fukdawurld.github.io/fdw-kit/). Le lot 3 est terminé ; chaque page du site publié répond et chaque exemple y affiche la même sortie que Node.
  - Sur `main`, la CI publie sur GitHub Pages la documentation qu'elle vient de vérifier (job `publish`). Un push n'interrompt plus une CI de `main` en cours.
  - `npm run docs:examples` clique sur chaque bouton « Exécuter » dans Chrome et compare avec la sortie de Node. Il pilote le Chrome de la machine (`playwright-core`), sans télécharger de navigateur.
- La publication sur npm est déscopée pour l'instant. Seule la documentation sera publiée, sur GitHub Pages, une fois tout le reste terminé.
- Lot 2 : `@fdw-kit/events` est livré selon son [design](design/events.md), avec son guide, le tutoriel « Enchaîner des pipelines avec des événements » et deux exemples vivants.
  - Le jeton de profondeur est tranché : le listener le reçoit en second argument et émet avec lui ; il porte la suite des événements qui ont mené là.
  - Une chaîne en échec le reste, même si un listener attrape l'erreur, comme dans `pipeline`.
  - `events` ne dépend pas de `pipeline` : les événements s'enregistrent dans la valeur du pipeline, et `emitAll` les émet après le commit.
  - La référence d'API est générée par package, sous `api/<package>`.
- Le dépôt est créé : `pipeline` vient de `fdw-dnd5/kit/pipeline`, avec ses modifications non commitées ; son historique reste dans `fdw-dnd5`.
- L'espace de travail (Nx, TypeScript, ESLint, Prettier, Vitest), la couverture, le CI et la documentation Starlight (guides, un tutoriel, la référence d'API) sont en place.
- `pipeline` : `run` libère toujours son contexte. Après une erreur, ou un premier passage sans middleware, tout `run` suivant levait « Pipeline is already running ». `abort()` pendant un `run` ne fait plus planter celui-ci.
- `pipeline` : `defineOrders`, `before`, `after`, les erreurs et les types sont exportés ; sans eux, aucun `order` ne pouvait être construit hors du package.
- `pipeline` est terminé selon sa [spécification](../packages/pipeline/specs/specifications.md), qui dit les décisions prises :
  - les pipelines imbriqués (`ctx.run`) partagent la transaction et le journal de leur parent ;
  - `ctx.refuse` donne un résultat `failure` typé ; `ctx.recover` récupère une erreur et annule ce qu'elle laissait ;
  - un `AbortSignal` remplace `Pipeline.abort()`, qui faisait réussir un `run` interrompu ;
  - l'entrée est copiée au lieu d'être gelée ; une instance de classe, une `Map` ou une `Date` est refusée ;
  - le journal ne garde plus la fonction du middleware, et `replay` le rejoue ;
  - Immer n'apparaît plus dans les types publics, ni `any` ; `DeepReadonly` est retiré.
- `pipeline` : un `next()` non attendu ne provoque plus de rejet non géré ; la première erreur d'un `run` l'emporte sur les suivantes ; désinscrire deux fois un middleware enregistré deux fois n'en retire qu'un.
- Un second tutoriel, « Refuser, imbriquer, récupérer », et des tests de propriété avec fast-check.
