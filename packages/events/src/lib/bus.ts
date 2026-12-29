import { EventDepthError, EventError } from './errors.js';
import { frozenCopy } from './freeze.js';
import type {
  Emitter,
  EventBusOptions,
  EventName,
  EventOf,
  EventToken,
  Listener,
} from './types.js';

/** What the tokens of one root emission share: its first error. */
class Failure {
  error?: EventError;

  /** Records why the chain fails; returns the error that comes first. */
  record(error: EventError): EventError {
    return (this.error ??= error);
  }
}

type Dispatch<M> = (
  events: readonly EventOf<M>[],
  chain: readonly string[],
  failure: Failure,
) => Promise<void>;

class Token<M> implements EventToken<M> {
  private _pending?: Promise<void>;
  private _ended = false;

  constructor(
    readonly chain: readonly string[],
    private readonly _failure: Failure,
    private readonly _dispatch: Dispatch<M>,
  ) {
    // The methods can be destructured.
    this.emit = this.emit.bind(this);
    this.emitAll = this.emitAll.bind(this);
  }

  emit<K extends EventName<M>>(name: K, data: M[K]): Promise<void> {
    return this.emitAll([{ name, data }]);
  }

  emitAll(events: readonly EventOf<M>[]): Promise<void> {
    if (this._ended) {
      // Nobody waits for the chain any more: only this promise can tell.
      return Promise.reject(this.misuse('Token used after its listener'));
    }
    let promise: Promise<void>;
    if (this._pending) {
      const error = this.misuse('Token used before its last emission is over');
      promise = Promise.reject(this._failure.record(error));
    } else {
      promise = this._dispatch(events, this.chain, this._failure).finally(
        () => {
          this._pending = undefined;
        },
      );
      this._pending = promise;
    }
    // The chain keeps the error: a promise not awaited is safe.
    promise.catch(() => undefined);
    return promise;
  }

  /** Waits for what the listener emitted, even without awaiting it. */
  async end(): Promise<void> {
    while (this._pending) {
      await this._pending.catch(() => undefined);
    }
    this._ended = true;
  }

  private misuse(message: string): EventError {
    return new EventError(message, { chain: this.chain });
  }
}

/**
 * Carries the events of `M`, which gives the data of each name:
 * `{ 'stock.low': { left: number } }`.
 */
export class EventBus<M> implements Emitter<M> {
  private readonly _maxDepth: number;
  private readonly _listeners = new Map<
    PropertyKey,
    readonly { listener: Listener<M> }[]
  >();

  constructor({ maxDepth = 50 }: EventBusOptions = {}) {
    if (!Number.isInteger(maxDepth) || maxDepth < 1) {
      throw new RangeError(
        `maxDepth must be a positive integer, not ${maxDepth}`,
      );
    }
    this._maxDepth = maxDepth;
    // The methods can be destructured.
    this.emit = this.emit.bind(this);
    this.emitAll = this.emitAll.bind(this);
  }

  /**
   * Subscribes to an event; returns the function that unsubscribes. An event
   * being emitted keeps the listeners it started with.
   */
  on<K extends EventName<M>>(name: K, listener: Listener<M, K>): () => void {
    // Unique, even when the same function subscribes twice.
    const entry = { listener: listener as Listener<M> };
    this._listeners.set(name, [...this.listenersOf(name), entry]);
    return () => {
      this._listeners.set(
        name,
        this.listenersOf(name).filter((other) => other !== entry),
      );
    };
  }

  /** Starts a new chain. From a listener, emit with its token instead. */
  emit<K extends EventName<M>>(name: K, data: M[K]): Promise<void> {
    return this.emitAll([{ name, data }]);
  }

  /** Starts a new chain. From a listener, emit with its token instead. */
  emitAll(events: readonly EventOf<M>[]): Promise<void> {
    return this.dispatchAll(events, [], new Failure());
  }

  private listenersOf(name: PropertyKey) {
    return this._listeners.get(name) ?? [];
  }

  private async dispatchAll(
    events: readonly EventOf<M>[],
    parents: readonly string[],
    failure: Failure,
  ): Promise<void> {
    if (failure.error) throw failure.error;
    // All of them first: nothing is emitted if one is wrong.
    const ready = events.map(({ name, data }) => {
      const chain = Object.freeze([...parents, name]);
      if (chain.length > this._maxDepth) {
        throw failure.record(new EventDepthError(this._maxDepth, chain));
      }
      try {
        return { name, chain, data: frozenCopy(data) };
      } catch (cause) {
        throw failure.record(
          new EventError(`Invalid data for "${name}"`, { chain, cause }),
        );
      }
    });
    for (const { name, chain, data } of ready) {
      await this.dispatch(name, data, chain, failure);
    }
  }

  private async dispatch<K extends EventName<M>>(
    name: K,
    data: M[K],
    chain: readonly string[],
    failure: Failure,
  ): Promise<void> {
    for (const { listener } of this.listenersOf(name)) {
      const token = new Token<M>(chain, failure, (events, parents, shared) =>
        this.dispatchAll(events, parents, shared),
      );
      try {
        await listener(data, token);
      } catch (cause) {
        // Kept only if nothing failed before, further down the chain.
        failure.record(
          new EventError(`A listener of "${name}" failed`, { chain, cause }),
        );
      }
      await token.end();
      // Even if the listener caught it.
      if (failure.error) throw failure.error;
    }
  }
}
