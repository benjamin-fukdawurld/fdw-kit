import { Draft, produce } from 'immer';
import {
  IMiddlewareContext,
  IPipelineContext,
  MiddlewareConfig,
  JournalEntry,
  DeepReadonly,
} from './types.js';
import { PipelineError, MiddlewareError } from './errors.js';
export class MiddlewareContext<C> implements IMiddlewareContext<C> {
  public ctx: IPipelineContext<C>;
  private _mw: MiddlewareConfig<C>;
  private _nextPromise?: Promise<void>;
  private _index: number;
  private _dispatch: (index: number) => Promise<void>;

  constructor({
    index,
    mw,
    ctx,
    dispatch,
  }: {
    index: number;
    mw: MiddlewareConfig<C>;
    ctx: IPipelineContext<C>;
    dispatch: (index: number) => Promise<void>;
  }) {
    this.ctx = ctx;
    this._mw = mw;
    this._dispatch = dispatch;
    this._index = index;

    this.update = this.update.bind(this);
    this.next = this.next.bind(this);
  }

  get value() {
    return this.ctx.value;
  }

  get journal(): DeepReadonly<JournalEntry<C>[]> {
    return this.ctx.journal;
  }

  update(fn: (draft: Draft<C>) => void) {
    try {
      this.ctx.value = produce(this.value, fn, (patches) =>
        this.ctx.log({ ...this._mw, patches }),
      );
    } catch (error) {
      const e = new MiddlewareError(`Middleware update failed`, {
        source: this._mw,
        cause: error,
        journal: this.ctx.journal,
      });
      this.ctx.fail(e);
    }
  }

  async next() {
    if (this._nextPromise) {
      const e = new PipelineError(`Middleware called next multiple times`, {
        source: this._mw,
        journal: this.ctx.journal,
      });
      this.ctx.fail(e);
    }
    this._nextPromise = this._dispatch(this._index + 1);
    this._nextPromise.catch(() => undefined);
    return this._nextPromise;
  }

  get completed(): Promise<void> {
    return this._nextPromise ?? Promise.resolve();
  }
}
