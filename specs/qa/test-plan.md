# Plan de test des packages

Ce qui est vérifié, package par package, et ce qui manque. La stratégie : [README.md](README.md).

## Les packages

### `packages/pipeline`

- **Vérifié** : l'ordre, l'interruption sans `next()`, `next()` appelé deux fois, le middleware fautif dans l'erreur, la liste figée au début du `run`, `removeBySource`, les invariants, l'asynchronisme, le `run` relancé après une erreur, refusé pendant un autre, interrompu par `abort()`.
- **Manques** : rejouer le journal, l'ordre par propriétés, une exception dans un invariant.

### `apps/docs`

- **Vérifié** : ce qu'affiche chaque exemple vivant des tutoriels (`src/examples/examples.spec.ts`).
- **Manques** : le bouton « Exécuter » dans un navigateur.

## La couverture relevée

Écrite par `npm run coverage`, puis `npm run coverage:update`. Un tiret : pas de code à couvrir.

<!-- coverage:start -->

| Package           |   Lines | Branches | Functions | Statements |
| ----------------- | ------: | -------: | --------: | ---------: |
| apps/docs         | 100.0 % |   75.0 % |   100.0 % |     97.2 % |
| packages/pipeline |  89.3 % |   83.6 % |    88.9 % |     88.3 % |

<!-- coverage:end -->
