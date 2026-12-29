import type { Draft, Patch } from 'immer';

export type DeepReadonly<T> = T extends (...args: any[]) => any
  ? T
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;

declare const orderBrand: unique symbol;
export type Order = number & { [orderBrand]: true };

type ContextUpdater<C> = (fn: (draft: Draft<C>) => void) => void;

export interface IMiddlewareContext<C> {
  readonly value: Readonly<C>;
  readonly journal: DeepReadonly<JournalEntry<C>[]>;
  update: ContextUpdater<C>;
  next: () => Promise<void>;
}

export type Middleware<C> = (context: IMiddlewareContext<C>) => Promise<void>;

export type MiddlewareConfig<C> = {
  label?: string;
  middleware: Middleware<C>;
  source: unknown;
  order: Order;
};

export type JournalEntry<C> = MiddlewareConfig<C> & {
  patches: Patch[];
};

export type Invariant<C> = (context: C) => string | null;

export interface IPipelineContext<C> {
  value: C;
  journal: DeepReadonly<JournalEntry<C>[]>;
  readonly failure: Error | undefined;
  readonly open: boolean;
  readonly closed: boolean;
  readonly aborted: boolean;

  fail(e: Error): void;
  log(entry: JournalEntry<C>): void;
  close(): void;
  abort(): void;
}
