import { Immer, enablePatches } from 'immer';
import { PipelineAbortError } from './errors.js';
import { frozenCopy } from './freeze.js';
import type { Draft, Journal, JournalEntry, Patch } from './types.js';

enablePatches();

// An instance of our own, not to depend on the global settings of Immer.
// `frozenCopy` freezes, Immer would freeze the objects of the middlewares.
const immer = new Immer({ autoFreeze: false });

interface Savepoint {
  readonly value: unknown;
  readonly entries: number;
}

/** What a root run and the runs nested in it share: one value, one journal. */
export class Transaction {
  /** The first error; it fails the whole run unless recovered. */
  failure?: Error;
  /** The innermost run in progress, the only one that may act. */
  scope?: object;

  private _value: unknown;
  private _entries: JournalEntry[] = [];
  private _over = false;
  private _updating = false;
  private readonly _frozen = new WeakSet<object>();

  constructor(
    input: unknown,
    readonly signal?: AbortSignal,
  ) {
    this._value = frozenCopy(input, this._frozen);
  }

  get value(): unknown {
    return this._value;
  }

  get size(): number {
    return this._entries.length;
  }

  /** Whether the root run has ended, on its own or aborted. */
  get over(): boolean {
    return this._over;
  }

  journal(start = 0): Journal {
    return Object.freeze(this._entries.slice(start));
  }

  update<C>(
    select: (root: unknown) => C,
    fn: (draft: Draft<C>) => void,
    { label, source, order }: Omit<JournalEntry, 'patches'>,
  ): void {
    if (this._updating) {
      throw new Error('update() called from the function of another update()');
    }
    this._updating = true;
    try {
      const [value, patches] = immer.produceWithPatches(
        this._value as object,
        (draft) => {
          const target = select(draft);
          if (target === null || typeof target !== 'object') {
            throw new TypeError('The value of a pipeline must be an object');
          }
          const returned: unknown = fn(target as Draft<C>);
          if (returned instanceof Promise) {
            returned.catch(() => undefined);
            throw new TypeError('The function of update() must be synchronous');
          }
        },
      );
      const frozenValue = frozenCopy(value, this._frozen);
      const frozenPatches = frozenCopy(patches, this._frozen) as Patch[];
      this._value = frozenValue;
      this._entries.push(
        Object.freeze({ label, source, order, patches: frozenPatches }),
      );
    } finally {
      this._updating = false;
    }
  }

  save(): Savepoint {
    return { value: this._value, entries: this._entries.length };
  }

  restore({ value, entries }: Savepoint): void {
    this._value = value;
    this._entries.length = entries;
    this.failure = undefined;
  }

  /** Runs `work`, given up as soon as the signal is aborted. */
  async settle<T>(work: () => Promise<T>): Promise<T> {
    const { signal } = this;
    let onAbort: () => void = () => undefined;
    const aborted = new Promise<never>((_, reject) => {
      onAbort = () => {
        this.failure = new PipelineAbortError({
          journal: this.journal(),
          cause: signal?.reason,
        });
        this._over = true;
        reject(this.failure);
      };
    });
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      if (signal?.aborted) {
        onAbort();
        return await aborted;
      }
      return await Promise.race([work(), aborted]);
    } finally {
      signal?.removeEventListener('abort', onAbort);
      this._over = true;
    }
  }
}

/** Applies a journal to the input of its run, which gives its result again. */
export function replay<C>(input: C, journal: Journal): C {
  const patches = journal.flatMap((entry) =>
    entry.patches.map((patch) => ({ ...patch, path: [...patch.path] })),
  );
  return frozenCopy(
    immer.applyPatches(frozenCopy(input) as object, patches),
  ) as C;
}
