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
- `ctx.update(fn)`, pour la modifier : `fn` reçoit un brouillon, est synchrone,
  et ce qu'elle renvoie est ignoré ;
- `ctx.next()`, pour exécuter la suite. Ne pas l'appeler s'arrête là ;
  l'appeler deux fois est une erreur ;
- `ctx.journal`, ce qui a déjà changé ;
- `ctx.refuse()`, `ctx.run()`, `ctx.recover()` et `ctx.signal`, plus bas.

La liste des middlewares est figée au début d'une exécution : un middleware
ajouté entre-temps attend la suivante.

## Les ordres

`defineOrders(['roll', 'damage'])` donne des ordres nommés, assez espacés pour
s'y glisser avec `before(order.damage)` et `after(order.roll)`.

## Le résultat et le journal

`run` donne `{ status: 'success', value, journal }`. Chaque appel à `update`
ajoute une entrée au journal : `label`, `source`, `order` et `patches` (`op`,
`path`, `value`). `replay(input, journal)` redonne le résultat.

## Les refus

Un refus prévu par les règles est un résultat, pas une erreur. Déclarer ceux qui
sont possibles, leur code préfixé par un domaine :

```ts
type StockRefusal = { code: 'stock.sold-out'; detail: { missing: number } };
const pipeline = new Pipeline<Stock, StockRefusal>();
```

`ctx.refuse({ code, detail })` termine alors l'exécution, qui donne
`{ status: 'failure', reason, journal }` : rien n'est appliqué, et le journal
dit ce qui avait été fait jusque-là. Un pipeline qui ne déclare aucun refus
donne toujours un `success` : inutile de tester `status`.

## Les pipelines imbriqués

`await ctx.run(pipeline, select, { invariants })` exécute un autre pipeline sur
une partie de la valeur, dans la **même transaction** : ses changements
rejoignent le journal de son parent, et sont annulés avec lui. `select` renvoie
un objet _de_ la valeur, comme `(cart) => cart.stock`, jamais une copie.

- Refusée, l'exécution imbriquée est annulée seule, et son parent décide quoi
  faire du résultat.
- Ses invariants sont vérifiés quand elle se termine, pas à nouveau à la fin de
  son parent.
- Une erreur, ou un invariant violé, fait échouer toute l'exécution.
- Son parent attend : agir sur `ctx` entre-temps est une erreur, donc une seule
  exécution imbriquée à la fois.
- Les chemins des patches partent de la valeur de l'exécution racine.

Appeler `pipeline.run()` depuis un middleware lance, lui, une exécution
indépendante.

## Les erreurs

| Erreur                    | Quand                                                         |
| ------------------------- | ------------------------------------------------------------- |
| `PipelineError`           | Un middleware a planté (voir `cause`), ou a mal utilisé `ctx` |
| `MiddlewareError`         | La fonction donnée à `ctx.update()` a planté                  |
| `InvariantViolationError` | Un invariant a refusé la valeur finale, ou a planté           |
| `PipelineAbortError`      | Le `signal` a été annulé (sa raison est dans `cause`)         |

Chacune porte le `journal` jusque-là ; les deux premières, le middleware fautif
dans `source`. L'entrée n'est jamais modifiée, quoi qu'il arrive.

Attraper le rejet de `ctx.next()` ou de `ctx.run()` ne récupère rien :
l'exécution échoue quand même. Pour récupérer, le dire avec
`await ctx.recover(fn, handler)` : si `fn` échoue, ce qui a changé depuis est
annulé, puis `handler` reçoit l'erreur. Un refus et une annulation ne se
récupèrent pas.

## Annuler

`pipeline.run(input, { signal })` prend un `AbortSignal`. Une fois annulée,
l'exécution échoue aussitôt, même si un middleware ne finit jamais, et rien
n'est appliqué. Transmettre `ctx.signal` à ce qu'un middleware attend, pour que
cela s'arrête aussi.

## Les limites

- L'entrée est faite d'objets simples et de tableaux ; une instance de classe,
  une `Map` ou une `Date` est refusée.
- L'entrée est copiée, pas gelée ; le résultat est **gelé**, en profondeur.
  Redonné à `run`, il n'est pas copié à nouveau.
