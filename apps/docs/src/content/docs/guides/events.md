---
title: Events
description: Subscriptions, tokens, depth and errors of @fdw-kit/events.
sidebar:
  order: 3
---

Events chain **independent** pipelines, each with its own value and its own
commit, and tell the outside (an interface, a log) what happened.

## Declaring and subscribing

A type gives the data of each event. Names are prefixed by their domain; one
without a prefix is refused by the compiler.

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

`on` returns the function that unsubscribes. An event being emitted keeps the
listeners it started with.

## Emitting

`await bus.emit('stock.low', { left: 1 })` calls the listeners **one by one**,
in the order they subscribed. It resolves once all of them are over, with
everything they emitted in turn.

The data are plain objects and arrays. Listeners share a frozen copy; an
instance of a class, a `Map` or a `Date` is refused.

## Emitting from a listener

A listener receives a **token** as its second argument, and emits with it:

```ts
bus.on('stock.low', async (data, token) => {
  await token.emit('stock.received', { quantity: 10 });
});
```

`token.chain` holds the names of the events that led there. Its length is the
depth: beyond `maxDepth`, 50 by default, the chain fails with an
`EventDepthError`. This is what stops a loop.

```ts
const bus = new EventBus<ShopEvents>({ maxDepth: 10 });
```

- `bus.emit` in a listener starts a new chain, from zero: a loop written that
  way is **not** stopped. Always use the token.
- One emission at a time: await it before the next one, or use `emitAll`.
- The token no longer works once its listener is over.

The bus and the token are both an `Emitter<ShopEvents>`: a function that takes
one can be called from both.

## After a pipeline

An event must only leave once its pipeline has succeeded. So record it in the
value, like any other change, and emit it afterwards:

```ts
interface Stock {
  left: number;
  events: EventOf<ShopEvents>[];
}

// In a middleware
ctx.update((stock) => {
  stock.events.push({ name: 'stock.low', data: { left: stock.left } });
});

// Once run
const { value } = await pipeline.run({ left, events: [] });
left = value.left;
await bus.emitAll(value.events);
```

A refusal, an error or a `ctx.recover()` undoes the recorded events with the
rest. A nested pipeline can only record in the part of the value it is given.

## Errors

| Error             | When                                                               |
| ----------------- | ------------------------------------------------------------------ |
| `EventError`      | A listener threw (see `cause`), wrong data, or a misused token     |
| `EventDepthError` | More than `maxDepth` chained events; it is an `EventError` as well |

Both have the `chain` of names that led to the error. The first error stops the
whole chain: no other listener is called, and catching it in a listener recovers
nothing. What was already committed **stays**.
