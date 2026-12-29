---
title: Les pipelines
description: Ordre, modifications, journal, erreurs et invariants de @fdw-kit/pipeline.
sidebar:
  order: 2
---

Un pipeline réalise **une** action. Des règles indépendantes s'y accrochent
comme middlewares ; l'appelant reçoit une nouvelle valeur et un journal qui
l'explique, ou une erreur et aucun changement.

## Les middlewares

`pipeline.use()` prend :

| Champ        | Rôle                                                              |
| ------------ | ----------------------------------------------------------------- |
| `middleware` | `async (ctx) => { … }`                                            |
| `order`      | Le plus petit passe en premier ; à égalité, le premier enregistré |
| `source`     | Ce qui l'a posé, pour `removeBySource(source)`                    |
| `label`      | Facultatif, un nom lisible, qu'on retrouve dans le journal        |

Il renvoie une fonction qui retire le middleware. Un middleware reçoit :

- `ctx.value`, la valeur courante, en lecture seule ;
- `ctx.update(fn)`, pour la modifier : `fn` reçoit un brouillon ;
- `ctx.next()`, pour exécuter la suite. Ne pas l'appeler s'arrête là ;
  l'appeler deux fois est une erreur ;
- `ctx.journal`, ce qui a déjà changé.

La liste des middlewares est figée au début d'une exécution : un middleware
ajouté entre-temps attend la suivante.

## Les ordres

`defineOrders(['roll', 'damage'])` donne des ordres nommés, assez espacés pour
s'y glisser avec `before(order.damage)` et `after(order.roll)`.

## Les erreurs

| Erreur                    | Quand                                                            |
| ------------------------- | ---------------------------------------------------------------- |
| `PipelineError`           | Un middleware a planté (voir `cause`), ou a mal utilisé `next()` |
| `MiddlewareError`         | La fonction donnée à `ctx.update()` a planté                     |
| `InvariantViolationError` | Un invariant a refusé la valeur finale                           |

Chacune porte le `journal` jusque-là ; les deux premières, le middleware fautif
dans `source`. L'entrée n'est jamais modifiée, quoi qu'il arrive.

## Les limites

- Un pipeline fait une exécution à la fois : le relancer depuis un de ses
  propres middlewares lève une `PipelineError`.
- L'entrée est **gelée**, en profondeur : passer des objets simples.
