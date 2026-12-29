# Plan de test des packages

Ce qui est vérifié, package par package, et ce qui manque. La stratégie : [README.md](README.md).

## Les packages

### `packages/events`

- **Vérifié** : les listeners attendus un par un dans l'ordre d'abonnement (aussi par propriété), la désinscription, la liste figée au début d'un événement, les données copiées et gelées, les données refusées avant toute émission, la chaîne terminée avant le listener suivant, même non attendue, la première erreur qui arrête tout, même attrapée, le jeton utilisé deux fois à la fois ou trop tard, la profondeur maximale, les types des noms et des données.

### `packages/pipeline`

- **Vérifié** : l'ordre, l'interruption sans `next()`, `next()` appelé deux fois, le middleware fautif dans l'erreur, la liste figée au début du `run`, `removeBySource`, les invariants, l'asynchronisme, le `run` relancé après une erreur, les pipelines imbriqués, les refus, `recover`, l'annulation par `AbortSignal`, l'entrée ni gelée ni modifiée, une exception dans un invariant ; par propriétés, l'ordre et le journal rejoué.

### `apps/docs`

- **Vérifié** : ce qu'affiche chaque exemple vivant des tutoriels (`src/examples/examples.spec.ts`).
- **Vérifié dans Chrome** : le bouton « Exécuter » de chaque exemple, en anglais et en français, donc les packages que les exemples utilisent (`npm run docs:examples`).
- **Manques** : les autres navigateurs.

## La couverture relevée

Écrite par `npm run coverage`, puis `npm run coverage:update`. Un tiret : pas de code à couvrir.

<!-- coverage:start -->

| Package           |   Lines | Branches | Functions | Statements |
| ----------------- | ------: | -------: | --------: | ---------: |
| apps/docs         | 100.0 % |   83.3 % |   100.0 % |     98.5 % |
| packages/events   | 100.0 % |  100.0 % |   100.0 % |    100.0 % |
| packages/pipeline |  99.2 % |   97.9 % |    98.5 % |     98.9 % |

<!-- coverage:end -->
