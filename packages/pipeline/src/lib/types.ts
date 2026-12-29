import type { Pipeline } from './pipeline.js';

type Primitive = string | number | bigint | boolean | symbol | null | undefined;

/** The writable view of a value that `update` hands over. */
export type Draft<T> = T extends Primitive | ((...args: never[]) => unknown)
  ? T
  : T extends object
    ? { -readonly [K in keyof T]: Draft<T[K]> }
    : T;

declare const orderBrand: unique symbol;
export type Order = number & { [orderBrand]: true };

/** One elementary change; `path` starts at the value given to the root run. */
export interface Patch {
  readonly op: 'add' | 'remove' | 'replace';
  readonly path: readonly (string | number)[];
  readonly value?: unknown;
}

/** One call to `update`: what changed, and because of what. */
export interface JournalEntry {
  readonly label?: string;
  readonly source: unknown;
  readonly order: Order;
  readonly patches: readonly Patch[];
}

export type Journal = readonly JournalEntry[];

/**
 * A refusal foreseen by the rules. The code is prefixed by its domain
 * (`stock.sold-out`); a union of refusals types the detail of each code.
 */
export interface Refusal {
  readonly code: `${string}.${string}`;
  readonly detail?: unknown;
}

export interface RunSuccess<C> {
  readonly status: 'success';
  readonly value: C;
  readonly journal: Journal;
}

/** Nothing is applied; the journal says what had been done before refusing. */
export interface RunFailure<R extends Refusal> {
  readonly status: 'failure';
  readonly reason: R;
  readonly journal: Journal;
}

/** Always a success for a pipeline that declares no refusal. */
export type RunResult<C, R extends Refusal = never> =
  RunSuccess<C> | ([R] extends [never] ? never : RunFailure<R>);

/** Returns a message when the value breaks a rule, `null` otherwise. */
export type Invariant<C> = (value: C) => string | null;

export interface NestedRunOptions<C> {
  /** Checked on the final value, before anything is applied. */
  invariants?: readonly Invariant<C>[];
}

export interface RunOptions<C> extends NestedRunOptions<C> {
  /** Cancels the run, which rejects with a `PipelineAbortError`. */
  signal?: AbortSignal;
}

export interface IMiddlewareContext<C, R extends Refusal = never> {
  /** The current value, frozen. */
  readonly value: Readonly<C>;
  /** What this run has changed so far. */
  readonly journal: Journal;
  /** The signal given to the root run, to pass on to what is awaited. */
  readonly signal: AbortSignal | undefined;
  /** Changes the value; `fn` is synchronous and what it returns is ignored. */
  update(fn: (draft: Draft<C>) => void): void;
  /** Runs what follows. */
  next(): Promise<void>;
  /** Ends the run with a `failure` result, and applies nothing. */
  refuse(reason: R): never;
  /**
   * Runs another pipeline on a part of this value, within the same
   * transaction. `select` returns an object **of** the value, not a copy.
   * A refusal undoes the nested run only; an error fails the whole run.
   */
  run<D, S extends Refusal = never>(
    pipeline: Pipeline<D, S>,
    select: (value: C) => D,
    options?: NestedRunOptions<D>,
  ): Promise<RunResult<D, S>>;
  /**
   * Runs `fn`; if it fails, undoes what was changed since and returns what
   * `handler` returns. Neither a refusal nor a cancellation is recovered.
   */
  recover<T>(
    fn: () => T | Promise<T>,
    handler: (error: unknown) => T | Promise<T>,
  ): Promise<T>;
}

export type Middleware<C, R extends Refusal = never> = (
  context: IMiddlewareContext<C, R>,
) => Promise<void>;

export type MiddlewareConfig<C, R extends Refusal = never> = {
  label?: string;
  middleware: Middleware<C, R>;
  source: unknown;
  order: Order;
};
