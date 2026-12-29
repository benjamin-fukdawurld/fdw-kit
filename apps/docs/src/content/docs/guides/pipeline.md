---
title: Pipelines
description: Order, updates, journal, errors and invariants of @fdw-kit/pipeline.
sidebar:
  order: 2
---

A pipeline carries out **one** action. Independent rules plug into it as
middlewares; the caller gets a new value and a journal that explains it, or an
error and no change at all.

## Middlewares

`pipeline.use()` takes:

| Field        | Role                                                          |
| ------------ | ------------------------------------------------------------- |
| `middleware` | `async (ctx) => { … }`                                        |
| `order`      | The smallest runs first; at equal order, the first registered |
| `source`     | What registered it, for `removeBySource(source)`              |
| `label`      | Optional, readable name, found again in the journal           |

It returns a function that removes the middleware. A middleware receives:

- `ctx.value`, the current value, read only;
- `ctx.update(fn)`, to change it: `fn` receives a draft;
- `ctx.next()`, to run what follows. Not calling it stops there; calling it
  twice is an error;
- `ctx.journal`, what has changed so far.

The list of middlewares is frozen when a run starts: a middleware added
meanwhile waits for the next one.

## Orders

`defineOrders(['roll', 'damage'])` gives named orders, far enough apart to slip
in between with `before(order.damage)` and `after(order.roll)`.

## Errors

| Error                     | When                                                  |
| ------------------------- | ----------------------------------------------------- |
| `PipelineError`           | A middleware threw (see `cause`), or misused `next()` |
| `MiddlewareError`         | The function given to `ctx.update()` threw            |
| `InvariantViolationError` | An invariant refused the final value                  |

Each one has the `journal` so far; the first two, the faulty middleware in
`source`. The input is never modified, whatever happens.

## Limits

- A pipeline does one run at a time: running it again from one of its own
  middlewares throws a `PipelineError`.
- The input is **frozen**, deeply: pass plain objects.
