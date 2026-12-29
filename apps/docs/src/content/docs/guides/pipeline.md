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
- `ctx.update(fn)`, to change it: `fn` receives a draft, is synchronous, and
  what it returns is ignored;
- `ctx.next()`, to run what follows. Not calling it stops there; calling it
  twice is an error;
- `ctx.journal`, what has changed so far;
- `ctx.refuse()`, `ctx.run()`, `ctx.recover()` and `ctx.signal`, below.

The list of middlewares is frozen when a run starts: a middleware added
meanwhile waits for the next one.

## Orders

`defineOrders(['roll', 'damage'])` gives named orders, far enough apart to slip
in between with `before(order.damage)` and `after(order.roll)`.

## Result and journal

`run` resolves to `{ status: 'success', value, journal }`. Each call to `update`
adds an entry to the journal: `label`, `source`, `order` and `patches` (`op`,
`path`, `value`). `replay(input, journal)` gives the result again.

## Refusals

A refusal foreseen by the rules is a result, not an error. Declare the possible
ones, their code prefixed by a domain:

```ts
type StockRefusal = { code: 'stock.sold-out'; detail: { missing: number } };
const pipeline = new Pipeline<Stock, StockRefusal>();
```

`ctx.refuse({ code, detail })` then ends the run, which resolves to
`{ status: 'failure', reason, journal }`: nothing is applied, and the journal
says what had been done until then. A pipeline that declares no refusal always
gives a `success`: no need to test `status`.

## Nested pipelines

`await ctx.run(pipeline, select, { invariants })` runs another pipeline on a
part of the value, in the **same transaction**: its changes join the journal of
its parent, and are undone with it. `select` returns an object _of_ the value,
such as `(cart) => cart.stock`, never a copy.

- Refused, the nested run is undone alone, and its parent decides what to do
  with the result.
- Its invariants are checked when it ends, not again at the end of its parent.
- An error, or a violated invariant, fails the whole run.
- Its parent waits: acting on `ctx` meanwhile is an error, hence one nested run
  at a time.
- The paths of the patches start at the value of the root run.

Calling `pipeline.run()` from a middleware starts an independent run instead.

## Errors

| Error                     | When                                                |
| ------------------------- | --------------------------------------------------- |
| `PipelineError`           | A middleware threw (see `cause`), or misused `ctx`  |
| `MiddlewareError`         | The function given to `ctx.update()` threw          |
| `InvariantViolationError` | An invariant refused the final value, or threw      |
| `PipelineAbortError`      | The `signal` was aborted (its reason is in `cause`) |

Each one has the `journal` so far; the first two, the faulty middleware in
`source`. The input is never modified, whatever happens.

Catching the rejection of `ctx.next()` or `ctx.run()` recovers nothing: the run
still fails. To recover, say so with `await ctx.recover(fn, handler)`: if `fn`
fails, what changed since is undone, then `handler` receives the error. A
refusal and a cancellation are not recovered.

## Cancelling

`pipeline.run(input, { signal })` takes an `AbortSignal`. Once aborted, the run
rejects at once, even if a middleware never ends, and nothing is applied. Pass
`ctx.signal` on to what a middleware awaits, for it to stop too.

## Limits

- The input is made of plain objects and arrays; an instance of a class, a
  `Map` or a `Date` is refused.
- The input is copied, not frozen; the result is **frozen**, deeply. Given back
  to `run`, it is not copied again.
