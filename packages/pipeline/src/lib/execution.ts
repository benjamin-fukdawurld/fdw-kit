import {
  InvariantViolationError,
  MiddlewareError,
  PipelineError,
} from './errors.js';
import type { Pipeline } from './pipeline.js';
import type { Transaction } from './transaction.js';
import type {
  Draft,
  IMiddlewareContext,
  Invariant,
  Journal,
  MiddlewareConfig,
  NestedRunOptions,
  Refusal,
  RunResult,
} from './types.js';

/** Thrown by `refuse` to unwind the middlewares of its run. */
class RefusalSignal<R extends Refusal> extends Error {
  constructor(readonly reason: R) {
    super(`Refused: ${reason.code}`);
    this.name = 'RefusalSignal';
  }
}

/** One run, root or nested: its part of the transaction. */
class Scope<C, R extends Refusal> {
  refusal?: RefusalSignal<R>;
  private readonly _start: number;

  constructor(
    readonly tx: Transaction,
    readonly select: (root: unknown) => C,
  ) {
    this._start = tx.size;
  }

  get value(): C {
    return this.select(this.tx.value);
  }

  get journal(): Journal {
    return this.tx.journal(this._start);
  }

  /** What unwinds the run, if anything does. An error outweighs a refusal. */
  get stopped(): Error | undefined {
    return this.tx.failure ?? this.refusal;
  }
}

class MiddlewareContext<C, R extends Refusal> implements IMiddlewareContext<
  C,
  R
> {
  private _pending: Promise<unknown>[] = [];
  private _nextCalled = false;
  private _recovering = false;
  private _ended = false;

  constructor(
    private readonly _scope: Scope<C, R>,
    private readonly _mw: MiddlewareConfig<C, R>,
    private readonly _dispatchNext: () => Promise<void>,
  ) {
    // The methods can be destructured.
    this.update = this.update.bind(this);
    this.next = this.next.bind(this);
    this.refuse = this.refuse.bind(this);
    this.run = this.run.bind(this);
    this.recover = this.recover.bind(this);
  }

  get value(): Readonly<C> {
    return this._scope.value;
  }

  get journal(): Journal {
    return this._scope.journal;
  }

  get signal(): AbortSignal | undefined {
    return this._scope.tx.signal;
  }

  update(fn: (draft: Draft<C>) => void): void {
    this.assertUsable();
    const { tx, select } = this._scope;
    try {
      tx.update(select, fn, this._mw);
    } catch (cause) {
      throw (
        this._scope.stopped ??
        this.fail(
          new MiddlewareError('Middleware update failed', {
            source: this._mw,
            journal: tx.journal(),
            cause,
          }),
        )
      );
    }
  }

  next(): Promise<void> {
    return this.track(async () => {
      this.assertUsable();
      if (this._nextCalled) {
        throw this.misuse('Middleware called next multiple times');
      }
      this._nextCalled = true;
      await this._dispatchNext();
    });
  }

  refuse(reason: R): never {
    this.assertUsable();
    this._scope.refusal = new RefusalSignal(reason);
    throw this._scope.refusal;
  }

  run<D, S extends Refusal = never>(
    pipeline: Pipeline<D, S>,
    select: (value: C) => D,
    { invariants }: NestedRunOptions<D> = {},
  ): Promise<RunResult<D, S>> {
    return this.track(async () => {
      this.assertUsable();
      const { tx, select: selectParent } = this._scope;
      try {
        const selected = select(this._scope.value);
        if (selected === null || typeof selected !== 'object') {
          throw new TypeError('select() must return an object');
        }
        // The changes made to a copy would be lost.
        if (selected !== select(this._scope.value)) {
          throw new TypeError('select() must return a part of the value');
        }
      } catch (cause) {
        throw this.misuse('Nested pipeline cannot start', cause);
      }
      return execute<D, S>(
        tx,
        pipeline.middlewares,
        (root) => select(selectParent(root)),
        invariants,
      );
    });
  }

  recover<T>(
    fn: () => T | Promise<T>,
    handler: (error: unknown) => T | Promise<T>,
  ): Promise<T> {
    return this.track(async () => {
      this.assertUsable();
      if (this._recovering) {
        throw this.misuse('recover() is already running in this middleware');
      }
      const { tx } = this._scope;
      const savepoint = tx.save();
      const pending = this._pending;
      let thrown: { error: unknown } | undefined;

      this._recovering = true;
      this._pending = [];
      try {
        try {
          const result = await fn();
          await this.settled();
          if (!this._scope.stopped) return result;
        } catch (error) {
          thrown = { error };
          // Stops what `fn` left running, before undoing it.
          this.stop(error);
          await this.settled();
        }
      } finally {
        this._recovering = false;
        this._pending = pending;
      }

      if (tx.over && tx.failure) throw tx.failure;
      if (this._scope.refusal) throw this._scope.stopped;
      const error = thrown ? thrown.error : tx.failure;
      tx.restore(savepoint);
      try {
        return await handler(error);
      } catch (e) {
        throw this.stop(e);
      }
    });
  }

  /** Records why the middleware threw; returns what must unwind the run. */
  stop(error: unknown): Error {
    const { stopped, tx } = this._scope;
    if (tx.failure) return tx.failure;
    if (stopped && error === stopped) return stopped;
    if (error instanceof PipelineError || error instanceof MiddlewareError) {
      return this.fail(error);
    }
    return this.misuse('Middleware failed', error);
  }

  /** Waits for everything the middleware started, even without awaiting it. */
  async settled(): Promise<void> {
    for (let count = -1; count !== this._pending.length;) {
      count = this._pending.length;
      await Promise.allSettled(this._pending);
    }
  }

  end(): void {
    this._ended = true;
  }

  private assertUsable(): void {
    const { stopped, tx } = this._scope;
    if (stopped) throw stopped;
    if (this._ended || tx.over) {
      throw this.misuse('Context used after the end of its middleware');
    }
    if (tx.scope !== this._scope) {
      throw this.misuse('Context used while a nested pipeline is running');
    }
  }

  private misuse(message: string, cause?: unknown): Error {
    return this.fail(
      new PipelineError(message, {
        source: this._mw,
        journal: this._scope.tx.journal(),
        cause,
      }),
    );
  }

  private fail(error: Error): Error {
    return (this._scope.tx.failure ??= error);
  }

  /** The errors are kept by the transaction: a promise not awaited is safe. */
  private track<T>(start: () => Promise<T>): Promise<T> {
    const pending = this._pending;
    const promise = start();
    promise.catch(() => undefined);
    pending.push(promise);
    return promise;
  }
}

function check<C>(
  scope: Scope<C, Refusal>,
  invariants: readonly Invariant<C>[],
): void {
  for (const invariant of invariants) {
    let message: string | null;
    try {
      message = invariant(scope.value);
    } catch (cause) {
      throw new InvariantViolationError('Invariant check failed', {
        journal: scope.tx.journal(),
        cause,
      });
    }
    if (message !== null) {
      throw new InvariantViolationError(`Invariant violated: ${message}`, {
        journal: scope.tx.journal(),
      });
    }
  }
}

/** Runs the middlewares on the part of the transaction that `select` gives. */
export async function execute<C, R extends Refusal>(
  tx: Transaction,
  registered: readonly MiddlewareConfig<C, R>[],
  select: (root: unknown) => C,
  invariants: readonly Invariant<C>[] = [],
): Promise<RunResult<C, R>> {
  const middlewares = [...registered];
  const parent = tx.scope;
  const savepoint = tx.save();
  const scope = new Scope<C, R>(tx, select);

  const dispatch = async (index: number): Promise<void> => {
    if (index >= middlewares.length) return;
    const mw = middlewares[index];
    const ctx = new MiddlewareContext(scope, mw, () => dispatch(index + 1));
    try {
      await mw.middleware(ctx);
    } catch (error) {
      ctx.stop(error);
    }
    await ctx.settled();
    ctx.end();
    if (scope.stopped) throw scope.stopped;
  };

  tx.scope = scope;
  try {
    await dispatch(0);
    check(scope, invariants);
    return { status: 'success', value: scope.value, journal: scope.journal };
  } catch (error) {
    if (!tx.failure && scope.refusal) {
      const { reason } = scope.refusal;
      const { journal } = scope;
      tx.restore(savepoint);
      return { status: 'failure', reason, journal } as RunResult<C, R>;
    }
    throw (tx.failure ??= error as Error);
  } finally {
    tx.scope = parent;
  }
}
