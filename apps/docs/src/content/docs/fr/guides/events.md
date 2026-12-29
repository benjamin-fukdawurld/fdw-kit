---
title: Les événements
description: Abonnements, jetons, profondeur et erreurs de @fdw-kit/events.
sidebar:
  order: 3
---

Les événements enchaînent des pipelines **indépendants**, chacun avec sa valeur
et son commit, et disent à l'extérieur (une interface, un journal) ce qui s'est
passé.

## Déclarer et s'abonner

Un type donne les données de chaque événement. Les noms sont préfixés par leur
domaine ; le compilateur refuse un nom sans préfixe.

```ts
import { EventBus } from '@fdw-kit/events';

interface ShopEvents {
  'stock.low': { left: number };
  'stock.received': { quantity: number };
}

const bus = new EventBus<ShopEvents>();
const off = bus.on('stock.low', async ({ left }, token) => {
  /* … */
});
```

`on` renvoie la fonction qui désabonne. Un événement en cours garde les
listeners avec lesquels il a commencé.

## Émettre

`await bus.emit('stock.low', { left: 1 })` appelle les listeners **un par un**,
dans l'ordre d'abonnement. La promesse se résout quand tous ont fini, avec tout
ce qu'ils ont émis à leur tour.

Les données sont des objets simples et des tableaux. Les listeners partagent une
copie gelée ; une instance de classe, une `Map` ou une `Date` est refusée.

## Émettre depuis un listener

Un listener reçoit un **jeton** en second argument, et émet avec lui :

```ts
bus.on('stock.low', async (data, token) => {
  await token.emit('stock.received', { quantity: 10 });
});
```

`token.chain` contient les noms des événements qui ont mené là. Sa longueur est
la profondeur : au-delà de `maxDepth`, 50 par défaut, la chaîne échoue avec une
`EventDepthError`. C'est ce qui arrête une boucle.

```ts
const bus = new EventBus<ShopEvents>({ maxDepth: 10 });
```

- `bus.emit` dans un listener ouvre une nouvelle chaîne, depuis zéro : une
  boucle écrite ainsi n'est **pas** arrêtée. Toujours passer par le jeton.
- Une émission à la fois : l'attendre avant la suivante, ou utiliser `emitAll`.
- Le jeton ne fonctionne plus une fois son listener terminé.

Le bus et le jeton sont tous deux un `Emitter<ShopEvents>` : une fonction qui en
reçoit un s'appelle depuis les deux.

## Après un pipeline

Un événement ne doit partir qu'une fois son pipeline réussi. On l'enregistre
donc dans la valeur, comme toute autre modification, et on l'émet ensuite :

```ts
interface Stock {
  left: number;
  events: EventOf<ShopEvents>[];
}

// Dans un middleware
ctx.update((stock) => {
  stock.events.push({ name: 'stock.low', data: { left: stock.left } });
});

// Après le run
const { value } = await pipeline.run({ left, events: [] });
left = value.left;
await bus.emitAll(value.events);
```

Un refus, une erreur ou un `ctx.recover()` annule les événements enregistrés
avec le reste. Un pipeline imbriqué ne peut enregistrer que dans la partie de la
valeur qu'il reçoit.

## Les erreurs

| Erreur            | Quand                                                                          |
| ----------------- | ------------------------------------------------------------------------------ |
| `EventError`      | Un listener a levé une exception (voir `cause`), données ou jeton mal utilisés |
| `EventDepthError` | Plus de `maxDepth` événements enchaînés ; c'est aussi une `EventError`         |

Les deux portent `chain`, les noms qui ont mené à l'erreur. La première erreur
arrête toute la chaîne : aucun autre listener n'est appelé, et l'attraper dans un
listener ne récupère rien. Ce qui est déjà validé **reste**.
