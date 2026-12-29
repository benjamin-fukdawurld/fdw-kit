import { produce } from 'immer';
import { deepFreeze } from './deep-freeze.js';
import { PipelineError } from './errors.js';
import { IPipelineContext, JournalEntry, DeepReadonly } from './types.js';

type PipelineStatus = 'open' | 'closed' | 'aborted';

export class PipelineContext<C> implements IPipelineContext<C> {
  private _value: DeepReadonly<C>;
  private _failure?: Error;
  private _status: PipelineStatus = 'open';

  private _journal: JournalEntry<C>[];

  constructor(value: C) {
    this._value = deepFreeze(produce(value, (draft) => draft));
    this._journal = [];
  }

  get value(): Readonly<C> {
    return this._value as Readonly<C>;
  }

  set value(value: C) {
    this._value = deepFreeze(value);
  }

  get failure(): Error | undefined {
    return this._failure;
  }

  get journal(): DeepReadonly<JournalEntry<C>[]> {
    return deepFreeze<JournalEntry<C>[]>([...this._journal]);
  }

  get open(): boolean {
    return this._status === 'open';
  }

  get closed(): boolean {
    return this._status === 'closed';
  }

  get aborted(): boolean {
    return this._status === 'aborted';
  }

  log(entry: JournalEntry<C>): void {
    if (this._status !== 'open') {
      throw new PipelineError('Cannot log to a closed context', {
        source: entry,
        journal: this._journal,
      });
    }

    this._journal.push(entry);
  }

  fail(e: Error): void {
    this._failure = e;
    this._status = 'closed';
    throw e;
  }

  close(): void {
    this._status = 'closed';
  }

  abort(): void {
    this._status = 'aborted';
  }
}
