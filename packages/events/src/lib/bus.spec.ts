import * as fc from 'fast-check';
import { EventBus } from './bus.js';
import { EventDepthError, EventError } from './errors.js';
import type { Emitter, EventOf, EventToken } from './types.js';

interface Events {
  'stock.low': { left: number };
  'stock.ordered': { quantity: number; tags?: string[] };
  'shop.closed': Record<string, never>;
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 1));

/** The error that `promise` rejects with. */
async function failure(promise: Promise<unknown>): Promise<EventError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(EventError);
  return error as EventError;
}

describe('subscribing', () => {
  it('awaits the listeners one by one, in the order of subscription', async () => {
    const bus = new EventBus<Events>();
    const log: string[] = [];
    bus.on('stock.low', async ({ left }) => {
      log.push(`a starts: ${left}`);
      await tick();
      log.push('a ends');
    });
    bus.on('stock.low', () => {
      log.push('b');
    });
    bus.on('shop.closed', () => {
      log.push('never');
    });

    await bus.emit('stock.low', { left: 1 });

    expect(log).toEqual(['a starts: 1', 'a ends', 'b']);
  });

  it('emits without any listener', async () => {
    await expect(
      new EventBus<Events>().emit('shop.closed', {}),
    ).resolves.toBeUndefined();
  });

  it('unsubscribes one subscription only, once', async () => {
    const bus = new EventBus<Events>();
    const listener = vi.fn();
    const off = bus.on('stock.low', listener);
    bus.on('stock.low', listener);
    off();
    off();
    await bus.emit('stock.low', { left: 1 });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps the listeners an emission started with', async () => {
    const bus = new EventBus<Events>();
    const log: string[] = [];
    bus.on('stock.low', () => {
      log.push('a');
      off();
      bus.on('stock.low', () => {
        log.push('late');
      });
    });
    const off = bus.on('stock.low', () => {
      log.push('b');
    });

    await bus.emit('stock.low', { left: 1 });
    expect(log).toEqual(['a', 'b']);
    log.length = 0;
    await bus.emit('stock.low', { left: 1 });
    expect(log).toEqual(['a', 'late']);
  });

  it('runs the listeners in order for any delays (property)', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.nat({ max: 3 }), { maxLength: 8 }),
        async (delays) => {
          const bus = new EventBus<Events>();
          const log: number[] = [];
          delays.forEach((delay, index) => {
            bus.on('stock.low', async () => {
              for (let i = 0; i < delay; i++) await Promise.resolve();
              log.push(index);
            });
          });
          await bus.emit('stock.low', { left: 0 });
          expect(log).toEqual(delays.map((_, index) => index));
        },
      ),
    );
  });
});

describe('data', () => {
  it('gives a frozen copy, and leaves the original alone', async () => {
    const bus = new EventBus<Events>();
    const data = { quantity: 2, tags: ['urgent'] };
    let received: Events['stock.ordered'] | undefined;
    bus.on('stock.ordered', async (given) => {
      await tick();
      received = given;
    });

    const emitted = bus.emit('stock.ordered', data);
    data.tags.push('changed meanwhile');
    await emitted;

    expect(received).toEqual({ quantity: 2, tags: ['urgent'] });
    expect(Object.isFrozen(received)).toBe(true);
    expect(Object.isFrozen(received?.tags)).toBe(true);
    expect(Object.isFrozen(data)).toBe(false);
  });

  it('refuses the instance of a class, before emitting anything', async () => {
    const bus = new EventBus<{ 'a.ok': object; 'a.date': { at: unknown } }>();
    const listener = vi.fn();
    bus.on('a.ok', listener);
    const error = await failure(
      bus.emitAll([
        { name: 'a.ok', data: Object.create(null) },
        { name: 'a.date', data: { at: new Date(0) } },
      ]),
    );
    expect(error.message).toBe('Invalid data for "a.date"');
    expect(error.chain).toEqual(['a.date']);
    expect(error.cause).toEqual(
      new TypeError('Only plain objects and arrays are supported, not Date'),
    );
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('chaining', () => {
  it('finishes what a listener emits before the next listener', async () => {
    const bus = new EventBus<Events>();
    const log: string[] = [];
    bus.on('stock.low', async (_, { chain, emit }) => {
      log.push(chain.join(' > '));
      await emit('stock.ordered', { quantity: 5 });
      log.push('ordered');
    });
    bus.on('stock.low', () => {
      log.push('second listener');
    });
    bus.on('stock.ordered', async (_, { chain }) => {
      await tick();
      log.push(chain.join(' > '));
    });

    await bus.emit('stock.low', { left: 1 });

    expect(log).toEqual([
      'stock.low',
      'stock.low > stock.ordered',
      'ordered',
      'second listener',
    ]);
  });

  it('waits for an emission that the listener did not await', async () => {
    const bus = new EventBus<Events>();
    const log: string[] = [];
    bus.on('stock.low', (_, token) => {
      void token.emit('stock.ordered', { quantity: 5 });
    });
    bus.on('stock.low', () => {
      log.push('second listener');
    });
    bus.on('stock.ordered', async () => {
      await tick();
      log.push('ordered');
    });
    await bus.emit('stock.low', { left: 1 });
    expect(log).toEqual(['ordered', 'second listener']);
  });

  it('emits recorded events in order, each one with what it causes', async () => {
    const bus = new EventBus<Events>();
    const log: string[] = [];
    bus.on('stock.low', async ({ left }, token) => {
      log.push(`low ${left}`);
      await token.emitAll([{ name: 'stock.ordered', data: { quantity: 5 } }]);
    });
    bus.on('stock.ordered', () => {
      log.push('ordered');
    });
    const recorded: EventOf<Events>[] = [
      { name: 'stock.low', data: { left: 2 } },
      { name: 'stock.low', data: { left: 1 } },
    ];
    await bus.emitAll(recorded);
    expect(log).toEqual(['low 2', 'ordered', 'low 1', 'ordered']);
  });

  it('lets a function emit from the bus or from a token', async () => {
    // It only knows the events of its own domain.
    const order = (events: Emitter<Pick<Events, 'stock.ordered'>>) =>
      events.emit('stock.ordered', { quantity: 5 });
    const bus = new EventBus<Events>();
    const chains: string[] = [];
    bus.on('stock.low', (_, token) => order(token));
    bus.on('stock.ordered', (_, { chain }) => {
      chains.push(chain.join(' > '));
    });
    await order(bus);
    await bus.emit('stock.low', { left: 1 });
    expect(chains).toEqual(['stock.ordered', 'stock.low > stock.ordered']);
  });
});

describe('errors', () => {
  it('stops the chain at the first error, and says where', async () => {
    const bus = new EventBus<Events>();
    const cause = new Error('no supplier');
    const never = vi.fn();
    bus.on('stock.low', async (_, token) => {
      await token.emit('stock.ordered', { quantity: 5 });
      never();
    });
    bus.on('stock.low', never);
    bus.on('stock.ordered', () => {
      throw cause;
    });
    bus.on('stock.ordered', never);
    bus.on('shop.closed', never);

    const error = await failure(
      bus.emitAll([
        { name: 'stock.low', data: { left: 1 } },
        { name: 'shop.closed', data: {} },
      ]),
    );

    expect(error.message).toBe('A listener of "stock.ordered" failed');
    expect(error.chain).toEqual(['stock.low', 'stock.ordered']);
    expect(error.cause).toBe(cause);
    expect(never).not.toHaveBeenCalled();
  });

  it('works again after an error', async () => {
    const bus = new EventBus<Events>();
    const off = bus.on('stock.low', () => {
      throw new Error('once');
    });
    await failure(bus.emit('stock.low', { left: 1 }));
    off();
    await expect(bus.emit('stock.low', { left: 1 })).resolves.toBeUndefined();
  });

  it('fails even if the listener catches it, or does not await', async () => {
    const cause = new Error('no supplier');
    for (const react of [
      async (token: EventToken<Events>) => {
        await token.emit('stock.ordered', { quantity: 5 }).catch(() => 0);
        // The chain is over: this one does not leave either.
        await token.emit('shop.closed', {}).catch(() => 0);
      },
      (token: EventToken<Events>) => {
        void token.emit('stock.ordered', { quantity: 5 });
      },
    ]) {
      const bus = new EventBus<Events>();
      const closed = vi.fn();
      bus.on('stock.low', (_, token) => react(token));
      bus.on('shop.closed', closed);
      bus.on('stock.ordered', () => {
        throw cause;
      });
      const error = await failure(bus.emit('stock.low', { left: 1 }));
      expect(error.cause).toBe(cause);
      expect(closed).not.toHaveBeenCalled();
    }
  });

  it('refuses two emissions at a time from one token', async () => {
    const bus = new EventBus<Events>();
    bus.on('stock.low', async (_, token) => {
      await Promise.all([
        token.emit('stock.ordered', { quantity: 1 }),
        token.emit('stock.ordered', { quantity: 2 }),
      ]);
    });
    bus.on('stock.ordered', tick);
    const error = await failure(bus.emit('stock.low', { left: 1 }));
    expect(error.message).toBe('Token used before its last emission is over');
    expect(error.chain).toEqual(['stock.low']);
  });

  it('refuses a token kept after its listener', async () => {
    const bus = new EventBus<Events>();
    let kept: EventToken<Events> | undefined;
    bus.on('stock.low', (_, token) => {
      kept = token;
    });
    await bus.emit('stock.low', { left: 1 });
    const error = await failure(
      (kept as EventToken<Events>).emit('shop.closed', {}),
    );
    expect(error.message).toBe('Token used after its listener');
  });
});

describe('depth', () => {
  /** A bus where an event causes itself, up to `times` times. */
  function loop(times: number, maxDepth?: number) {
    const bus = new EventBus<Events>({ maxDepth });
    const listener = vi.fn(
      async ({ left }: { left: number }, token: EventToken<Events>) => {
        if (left > 1) await token.emit('stock.low', { left: left - 1 });
      },
    );
    bus.on('stock.low', listener);
    return { run: () => bus.emit('stock.low', { left: times }), listener };
  }

  it('allows 50 chained events by default, not one more', async () => {
    await expect(loop(50).run()).resolves.toBeUndefined();

    const { run, listener } = loop(51);
    const error = await failure(run());
    expect(error).toBeInstanceOf(EventDepthError);
    expect(error.message).toBe('More than 50 chained events');
    expect(error.chain).toHaveLength(51);
    expect(listener).toHaveBeenCalledTimes(50);
  });

  it('takes another maximum', async () => {
    await expect(loop(2, 2).run()).resolves.toBeUndefined();
    await expect(loop(3, 2).run()).rejects.toThrow(EventDepthError);
  });

  it('counts the depth, not the events', async () => {
    const bus = new EventBus<Events>({ maxDepth: 2 });
    bus.on('stock.low', async (_, token) => {
      for (let i = 0; i < 5; i++) await token.emit('shop.closed', {});
    });
    await expect(bus.emit('stock.low', { left: 1 })).resolves.toBeUndefined();
  });

  it.each([0, -1, 1.5, NaN, Infinity])('refuses %s', (maxDepth) => {
    expect(() => new EventBus({ maxDepth })).toThrow(RangeError);
  });
});

it('types the names and the data', () => {
  const bus = new EventBus<Events & { unprefixed: object }>();
  // Never called: only the types matter.
  const wrong = () => [
    // @ts-expect-error unknown name
    bus.on('stock.unknown', () => undefined),
    // @ts-expect-error no domain
    bus.emit('unprefixed', {}),
    // @ts-expect-error wrong data
    bus.emit('stock.low', { left: '1' }),
    // @ts-expect-error the data of another event
    bus.emitAll([{ name: 'stock.low', data: { quantity: 1 } }]),
  ];
  expect(wrong).toBeTypeOf('function');
});
