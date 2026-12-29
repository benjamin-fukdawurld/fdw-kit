import { enablePatches, produce } from 'immer';
import {
  Invariant,
  JournalEntry,
  MiddlewareConfig,
  DeepReadonly,
} from './types.js';
import { PipelineContext } from './PipelineContext.js';
import { MiddlewareContext } from './MiddlewareContext.js';
import { PipelineValidator } from './PipelineValidator.js';
import { MiddlewareError, PipelineError } from './errors.js';

enablePatches();

export class Pipeline<C> {
  private _middlewares: MiddlewareConfig<C>[] = [];
  private _context?: PipelineContext<C>;

  get middlewares(): Readonly<MiddlewareConfig<C>[]> {
    return this._middlewares;
  }

  use(params: MiddlewareConfig<C>): () => void {
    let index = 0;
    while (
      index < this._middlewares.length &&
      this._middlewares[index].order <= params.order
    ) {
      index++;
    }
    this._middlewares.splice(index, 0, params);
    return () => {
      const index = this._middlewares.findIndex((m) => m === params);
      if (index !== -1) {
        this._middlewares.splice(index, 1);
      }
    };
  }

  abort(): PipelineContext<C> | undefined {
    if (!this._context) {
      return this._context;
    }

    this._context.abort();
    const context = this._context;
    this._context = undefined;
    return context;
  }

  remove(params: MiddlewareConfig<C>): number {
    const initialLength = this._middlewares.length;
    this._middlewares = this._middlewares.filter((m) => m !== params);
    return initialLength - this._middlewares.length;
  }

  removeBySource(source: unknown): number {
    const initialLength = this._middlewares.length;
    this._middlewares = this._middlewares.filter((m) => m.source !== source);
    return initialLength - this._middlewares.length;
  }

  async run(
    context: C,
    options?: { invariants?: Invariant<C>[] },
  ): Promise<{ value: C; journal: DeepReadonly<JournalEntry<C>[]> }> {
    if (this._context) {
      throw new PipelineError('Pipeline is already running', {
        source: undefined,
        journal: this._context.journal,
      });
    }

    const running = new PipelineContext<C>(context);
    this._context = running;
    try {
      return await this.execute(context, running, options?.invariants ?? []);
    } finally {
      // Whatever the outcome, the pipeline can run again.
      if (this._context === running) {
        this._context = undefined;
      }
    }
  }

  private async execute(
    context: C,
    running: PipelineContext<C>,
    invariants: Invariant<C>[],
  ): Promise<{ value: C; journal: DeepReadonly<JournalEntry<C>[]> }> {
    const validator = new PipelineValidator<C>(invariants, running);

    if (this._middlewares.length === 0) {
      const value = produce(context, () => undefined);

      validator.validate(context, running.journal);
      return { value, journal: running.journal };
    }

    const middlewares = [...this._middlewares];
    const dispatch = async (index: number) => {
      if (running.failure) {
        throw running.failure;
      }

      if (!running.open || index >= middlewares.length) {
        return;
      }

      try {
        const mw = middlewares[index];
        const mwCtx = new MiddlewareContext<C>({
          index,
          mw,
          ctx: running,
          dispatch,
        });

        await mw.middleware(mwCtx);
        await mwCtx.completed;
        if (running.failure) {
          throw running.failure;
        }

        if (!running.open) {
          return;
        }
      } catch (e) {
        if (e != running.failure) {
          if (e instanceof PipelineError || e instanceof MiddlewareError) {
            running.fail(e);
          } else {
            running.fail(
              new PipelineError(`Middleware failed`, {
                source: middlewares[index],
                cause: e instanceof Error ? e : new Error(String(e)),
                journal: running.journal,
              }),
            );
          }
        } else {
          throw e;
        }
      }
    };

    await dispatch(0);
    if (running.failure) {
      throw running.failure;
    }

    if (!running.open) {
      return { value: running.value, journal: running.journal };
    }

    validator.validate(running.value, running.journal);

    return { value: running.value, journal: running.journal };
  }
}
