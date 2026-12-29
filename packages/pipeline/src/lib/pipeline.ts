import { PipelineError } from './errors.js';
import { execute } from './execution.js';
import { Transaction } from './transaction.js';
import type {
  MiddlewareConfig,
  Refusal,
  RunOptions,
  RunResult,
} from './types.js';

/**
 * Carries out one action on a value of type `C`, which independent
 * middlewares read and change. `R` is the union of the refusals they may
 * give; without it, a run either succeeds or throws.
 */
export class Pipeline<C, R extends Refusal = never> {
  private _middlewares: MiddlewareConfig<C, R>[] = [];

  get middlewares(): readonly MiddlewareConfig<C, R>[] {
    return this._middlewares;
  }

  /** Registers a middleware; returns the function that removes it. */
  use(params: MiddlewareConfig<C, R>): () => void {
    let index = 0;
    while (
      index < this._middlewares.length &&
      this._middlewares[index].order <= params.order
    ) {
      index++;
    }
    this._middlewares.splice(index, 0, params);

    let registered = true;
    return () => {
      const index = this._middlewares.indexOf(params);
      if (registered && index !== -1) {
        this._middlewares.splice(index, 1);
      }
      registered = false;
    };
  }

  remove(params: MiddlewareConfig<C, R>): number {
    const initialLength = this._middlewares.length;
    this._middlewares = this._middlewares.filter((m) => m !== params);
    return initialLength - this._middlewares.length;
  }

  /** Removes everything a source registered; returns how many. */
  removeBySource(source: unknown): number {
    const initialLength = this._middlewares.length;
    this._middlewares = this._middlewares.filter((m) => m.source !== source);
    return initialLength - this._middlewares.length;
  }

  /**
   * Runs the middlewares on a copy of `input`, which is left untouched.
   *
   * Called from a middleware, this run is independent of the current one; to
   * share its transaction, use the `run` of the context.
   */
  async run(
    input: C,
    { invariants, signal }: RunOptions<C> = {},
  ): Promise<RunResult<C, R>> {
    let tx: Transaction;
    try {
      tx = new Transaction(input, signal);
    } catch (cause) {
      throw new PipelineError<C>('Invalid input', { journal: [], cause });
    }
    return tx.settle(() =>
      execute<C, R>(tx, this._middlewares, (root) => root as C, invariants),
    );
  }
}
