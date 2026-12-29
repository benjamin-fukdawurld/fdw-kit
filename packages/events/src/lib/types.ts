/** The names of the events of `M`, prefixed by their domain (`stock.low`). */
export type EventName<M> = keyof M & `${string}.${string}`;

/**
 * An event as a plain object, to be recorded now and emitted later. Without
 * `K`, the union of all the events of `M`.
 */
export type EventOf<M, K extends EventName<M> = EventName<M>> = {
  [N in K]: { readonly name: N; readonly data: M[N] };
}[K];

/**
 * What can emit the events of `M`: the bus, or the token of a listener. A
 * function that takes one can be called from both.
 */
export interface Emitter<M> {
  /**
   * Calls the listeners of an event one by one, in the order they subscribed;
   * resolves once everything they started in turn is over.
   *
   * Rejects with an `EventError` at the first failure: what follows is not
   * called, what is done is not undone.
   */
  emit<K extends EventName<M>>(name: K, data: M[K]): Promise<void>;
  /** Emits recorded events, each one once the previous is over. */
  emitAll(events: readonly EventOf<M>[]): Promise<void>;
}

/**
 * Given to a listener, to emit in turn: it carries the depth of the chain,
 * which `bus.emit` would start again from zero. It only works until its
 * listener is over, for one emission at a time.
 */
export interface EventToken<M> extends Emitter<M> {
  /** The names of the events that led here, this one last. */
  readonly chain: readonly string[];
}

/** `data` is a frozen copy, shared by the listeners. */
export type Listener<M, K extends EventName<M> = EventName<M>> = (
  data: Readonly<M[K]>,
  token: EventToken<M>,
) => void | Promise<void>;

export interface EventBusOptions {
  /** How many events may follow from one another; 50 by default. */
  maxDepth?: number;
}
