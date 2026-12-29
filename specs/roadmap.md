# Roadmap

Ce qui reste à faire, dans l'ordre. Ce qui est fait est au [journal](journal.md).

## Lot 1 : finir `pipeline`

Les écarts entre le code et sa [spécification](../packages/pipeline/specs/specifications.md) :

- **Pipelines imbriqués** (F8, Q1) : un `run` lancé depuis un middleware partage le brouillon et le journal de son parent. Aujourd'hui, chaque pipeline est indépendant, et se relancer soi-même est une erreur.
- **Annulation** (Q2) : un `AbortSignal`, traité comme un plantage. Aujourd'hui, un `run` interrompu par `abort()` **réussit** et rend la valeur partielle, sans vérifier les invariants.
- **Refus prévu par les règles** : un résultat à statut `success` ou `failure`, avec un code de raison préfixé par domaine et un détail typé.
- **`recover(fn, handler)`** (F16).
- **Immer hors de l'API** (N2) : `Draft` et `Patch` apparaissent dans les types publics ; `DeepReadonly` contient deux `any` (N1).
- **L'entrée gelée** (F9) : `run` gèle l'objet de l'appelant, en profondeur. Le documenter comme voulu, ou l'éviter.
- **Le journal** : une entrée enregistre aussi la fonction `middleware` ; ne garder que le label, la source, l'ordre et les patches (F11).
- **Tests** : rejouer le journal (acceptation 5), l'ordre par propriétés avec fast-check (acceptation 10).

## Lot 2 : `events`

Le package `@fdw-kit/events`, selon son [design](design/events.md), avec son guide et son tutoriel.

## Lot 3 : publier

- Les packages sur npm (`nx release`), pour que `fdw-tgk` et `fdw-dnd5` ne dépendent plus d'un clone voisin.
- La documentation sur GitHub Pages.
