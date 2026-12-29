import * as fc from 'fast-check';
import {
  InvariantViolationError,
  MiddlewareError,
  PipelineAbortError,
  PipelineError,
} from './errors.js';
import { defineOrders } from './order.js';
import { Pipeline } from './pipeline.js';
import { replay } from './transaction.js';
import type { IMiddlewareContext, Middleware, Order } from './types.js';

interface Save {
  bonus: number;
  total: number;
}
interface Attack {
  damage: number;
  save: Save;
  tags: string[];
}
type SaveRefusal =
  { code: 'save.immune'; detail: { to: string } } | { code: 'save.dead' };

const order = defineOrders(['first', 'second', 'third']);
const attack = (): Attack => ({
  damage: 10,
  save: { bonus: 2, total: 0 },
  tags: ['fire'],
});

/** A pipeline of these middlewares, named a, b, c… */
function chain<C>(...middlewares: Middleware<C>[]): Pipeline<C> {
  const pipeline = new Pipeline<C>();
  middlewares.forEach((middleware, index) => {
    const label = String.fromCharCode(97 + index);
    pipeline.use({ label, source: label, order: index as Order, middleware });
  });
  return pipeline;
}

const add =
  (damage: number): Middleware<Attack> =>
  async (ctx) => {
    ctx.update((draft) => {
      draft.damage += damage;
    });
    await ctx.next();
  };

const rollSave: Middleware<Save> = async (ctx) => {
  ctx.update((save) => {
    save.total = 10 + save.bonus;
  });
  await ctx.next();
};

const caught = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('The run should have failed');
    },
    (error: unknown) => error,
  );

const labels = (journal: readonly { label?: string }[]) =>
  journal.map(({ label }) => label);

describe('the input', () => {
  it('is neither frozen nor modified', async () => {
    const input = attack();
    const { value } = await chain(add(1)).run(input);
    expect(input).toEqual(attack());
    expect([input, input.save, input.tags].some(Object.isFrozen)).toBe(false);
    expect([value, value.save, value.tags].every(Object.isFrozen)).toBe(true);
  });

  it('can change during the run without any effect on it', async () => {
    const input = attack();
    const run = chain<Attack>(async (ctx) => {
      await Promise.resolve();
      await add(1)(ctx);
    }).run(input);
    input.damage = 100;
    expect((await run).value.damage).toBe(11);
  });

  it('is shared when it is already frozen', async () => {
    const { value } = await chain<Attack>().run(attack());
    expect((await chain<Attack>().run(value)).value).toBe(value);
  });

  it('must be made of plain objects', async () => {
    const error = await caught(new Pipeline().run({ at: new Map() }));
    expect(error).toBeInstanceOf(PipelineError);
    expect((error as Error).cause).toBeInstanceOf(TypeError);
  });

  it('must be an object to be updated', async () => {
    const pipeline = chain<number>(async (ctx) => ctx.update(() => undefined));
    expect(await caught(pipeline.run(1))).toBeInstanceOf(MiddlewareError);
  });
});

describe('update', () => {
  it('does not freeze the objects of the middleware', async () => {
    const tags = ['cold'];
    const { value } = await chain<Attack>(async (ctx) =>
      ctx.update((draft) => {
        draft.tags = tags;
      }),
    ).run(attack());
    tags.push('acid');
    expect(value.tags).toEqual(['cold']);
  });

  it('ignores what its function returns', async () => {
    const { value } = await chain<Attack>(async (ctx) =>
      ctx.update((draft) => (draft.damage = 3)),
    ).run(attack());
    expect(value).toEqual({ ...attack(), damage: 3 });
  });

  it('refuses an asynchronous function', async () => {
    const pipeline = chain<Attack>(async (ctx) =>
      ctx.update(async (draft) => {
        await Promise.resolve();
        draft.damage = 0;
      }),
    );
    expect(await caught(pipeline.run(attack()))).toBeInstanceOf(
      MiddlewareError,
    );
  });

  it('refuses another update within it', async () => {
    const pipeline = chain<Attack>(async (ctx) =>
      ctx.update(() => ctx.update(() => undefined)),
    );
    expect(await caught(pipeline.run(attack()))).toBeInstanceOf(
      MiddlewareError,
    );
  });

  it('is refused once the run is over', async () => {
    let kept!: IMiddlewareContext<Attack>;
    await chain<Attack>(async (ctx) => {
      kept = ctx;
    }).run(attack());
    expect(() => kept.update(() => undefined)).toThrow('after the end');
  });
});

describe('the journal', () => {
  it('keeps the label, the source, the order and the patches', async () => {
    const source = { name: 'an effect' };
    const pipeline = new Pipeline<Attack>();
    pipeline.use({
      label: 'x',
      source,
      order: order.second,
      middleware: add(1),
    });
    const { journal } = await pipeline.run(attack());
    expect(journal).toEqual([
      {
        label: 'x',
        source,
        order: 1000,
        patches: [{ op: 'replace', path: ['damage'], value: 11 }],
      },
    ]);
    expect(journal[0].source).toBe(source);
    expect(Object.isFrozen(source)).toBe(false);
  });

  it('gives the result again when replayed on the input', async () => {
    const change = fc.oneof(
      fc.record({ kind: fc.constant('damage' as const), by: fc.integer() }),
      fc.record({ kind: fc.constant('push' as const), tag: fc.string() }),
      fc.record({ kind: fc.constant('shift' as const) }),
      fc.record({ kind: fc.constant('save' as const), bonus: fc.integer() }),
      fc.record({ kind: fc.constant('nested' as const) }),
    );
    await fc.assert(
      fc.asyncProperty(fc.array(change), async (changes) => {
        const pipeline = chain<Attack>(
          ...changes.map((c): Middleware<Attack> => async (ctx) => {
            if (c.kind === 'nested') {
              await ctx.run(chain(rollSave), (v) => v.save);
            } else {
              ctx.update((draft) => {
                if (c.kind === 'damage') draft.damage += c.by;
                if (c.kind === 'push') draft.tags.push(c.tag);
                if (c.kind === 'shift') draft.tags.shift();
                if (c.kind === 'save')
                  draft.save = { bonus: c.bonus, total: 0 };
              });
            }
            await ctx.next();
          }),
        );
        const { value, journal } = await pipeline.run(attack());
        expect(journal).toHaveLength(changes.length);
        expect(replay(attack(), journal)).toEqual(value);
      }),
    );
  });
});

describe('the order', () => {
  it('is always the stable sort of the registrations', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: -3, max: 3 })),
        async (orders) => {
          const seen: number[] = [];
          const pipeline = new Pipeline<object>();
          orders.forEach((value, index) =>
            pipeline.use({
              source: index,
              order: value as Order,
              middleware: async (ctx) => {
                seen.push(index);
                await ctx.next();
              },
            }),
          );
          await pipeline.run({});
          const sorted = orders
            .map((value, index) => ({ value, index }))
            .sort((a, b) => a.value - b.value || a.index - b.index);
          expect(seen).toEqual(sorted.map(({ index }) => index));
        },
      ),
    );
  });

  it('removes a registration only once', () => {
    const pipeline = new Pipeline<Attack>();
    const config = { source: 'a', order: order.first, middleware: add(1) };
    const remove = pipeline.use(config);
    pipeline.use(config);
    remove();
    remove();
    expect(pipeline.middlewares).toHaveLength(1);
  });
});

describe('errors', () => {
  it('keep the original cause and the partial journal', async () => {
    const pipeline = chain<Attack>(add(1), async () => {
      throw 'a string';
    });
    const error = (await caught(
      pipeline.run(attack()),
    )) as PipelineError<Attack>;
    expect(error.cause).toBe('a string');
    expect(error.source?.label).toBe('b');
    expect(labels(error.journal)).toEqual(['a']);
  });

  it('are not recovered by catching next()', async () => {
    const pipeline = chain<Attack>(
      async (ctx) => {
        await ctx.next().catch(() => undefined);
      },
      async () => {
        throw new Error('boom');
      },
    );
    expect(await caught(pipeline.run(attack()))).toBeInstanceOf(PipelineError);
  });

  it('are reported even when next() is not awaited', async () => {
    const pipeline = chain<Attack>(
      async (ctx) => {
        void ctx.next();
        void ctx.next();
      },
      async () => undefined,
    );
    expect(await caught(pipeline.run(attack()))).toMatchObject({
      message: 'Middleware called next multiple times',
    });
  });

  it('come from an invariant that throws', async () => {
    const cause = new Error('boom');
    const error = await caught(
      chain(add(1)).run(attack(), {
        invariants: [
          () => {
            throw cause;
          },
        ],
      }),
    );
    expect(error).toBeInstanceOf(InvariantViolationError);
    expect(error).toMatchObject({ cause, journal: [{ label: 'a' }] });
  });
});

describe('refuse', () => {
  const refusing = (after: Middleware<Save, SaveRefusal> = rollSave) => {
    const pipeline = new Pipeline<Save, SaveRefusal>();
    pipeline.use({
      label: 'roll',
      source: 'roll',
      order: order.first,
      middleware: rollSave,
    });
    pipeline.use({
      label: 'immunity',
      source: 'immunity',
      order: order.second,
      middleware: async (ctx) =>
        ctx.refuse({ code: 'save.immune', detail: { to: 'fire' } }),
    });
    pipeline.use({ source: 'after', order: order.third, middleware: after });
    return pipeline;
  };

  it('ends the run with a typed failure', async () => {
    const after = vi.fn(rollSave);
    const input = attack().save;
    const result = await refusing(after).run(input);
    if (result.status !== 'failure') throw new Error('Expected a failure');
    if (result.reason.code === 'save.immune') {
      expect(result.reason.detail.to).toBe('fire');
    }
    expect(result.reason.code).toBe('save.immune');
    expect(labels(result.journal)).toEqual(['roll']);
    expect(after).not.toHaveBeenCalled();
    expect(input.total).toBe(0);
  });

  it('cannot be swallowed, nor recovered', async () => {
    const handler = vi.fn();
    const pipeline = refusing();
    pipeline.use({
      source: 'catch',
      order: -2 as Order,
      middleware: async (ctx) => {
        await ctx.next().catch(() => undefined);
      },
    });
    pipeline.use({
      source: 'recover',
      order: -1 as Order,
      middleware: async (ctx) => ctx.recover(ctx.next, handler),
    });
    const { status } = await pipeline.run(attack().save);
    expect(status).toBe('failure');
    expect(handler).not.toHaveBeenCalled();
  });

  it('gives way to an error', async () => {
    const pipeline = refusing();
    pipeline.use({
      source: 'broken',
      order: -1 as Order,
      middleware: async (ctx) => {
        await ctx.next().catch(() => undefined);
        throw new Error('boom');
      },
    });
    expect(await caught(pipeline.run(attack().save))).toBeInstanceOf(
      PipelineError,
    );
  });

  it('undoes a nested run only, and lets its parent decide', async () => {
    const { value, journal } = await chain<Attack>(
      add(1),
      async (ctx) => {
        const result = await ctx.run(refusing(), (v) => v.save);
        expect(result.status).toBe('failure');
        expect(ctx.value.save.total).toBe(0);
        await ctx.next();
      },
      add(2),
    ).run(attack());
    expect(value).toEqual({ ...attack(), damage: 13 });
    expect(labels(journal)).toEqual(['a', 'c']);
  });
});

describe('a nested run', () => {
  it('shares the value and the journal of its parent', async () => {
    const { value, journal } = await chain<Attack>(add(1), async (ctx) => {
      const nested = await ctx.run(chain(rollSave), (v) => v.save);
      expect(nested.value).toEqual({ bonus: 2, total: 12 });
      expect(nested.journal).toHaveLength(1);
      expect(ctx.value.save.total).toBe(12);
      ctx.update((draft) => {
        draft.damage -= draft.save.total;
      });
    }).run(attack());
    expect(value).toMatchObject({ damage: -1, save: { total: 12 } });
    expect(journal.map(({ patches }) => patches[0].path)).toEqual([
      ['damage'],
      ['save', 'total'],
      ['damage'],
    ]);
  });

  it('is undone when its parent fails later', async () => {
    const input = attack();
    const pipeline = chain<Attack>(async (ctx) => {
      await ctx.run(chain(rollSave), (v) => v.save);
      throw new Error('boom');
    });
    expect(await caught(pipeline.run(input))).toMatchObject({
      journal: [{ label: 'a' }],
    });
    expect(input).toEqual(attack());
  });

  it('fails its parent, even caught, when an invariant is violated', async () => {
    const pipeline = chain<Attack>(async (ctx) => {
      await ctx
        .run(chain(rollSave), (v) => v.save, { invariants: [() => 'no'] })
        .catch(() => undefined);
    });
    expect(await caught(pipeline.run(attack()))).toBeInstanceOf(
      InvariantViolationError,
    );
  });

  it('can be of the same pipeline', async () => {
    const pipeline = new Pipeline<Attack>();
    pipeline.use({
      source: 'echo',
      order: order.first,
      middleware: async (ctx) => {
        ctx.update((draft) => {
          draft.damage -= 5;
        });
        if (ctx.value.damage > 0) await ctx.run(pipeline, (v) => v);
      },
    });
    expect((await pipeline.run(attack())).value.damage).toBe(0);
  });

  it('is awaited even when the middleware does not', async () => {
    const slow: Middleware<Save> = async (ctx) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      await rollSave(ctx);
    };
    const { value } = await chain<Attack>(async (ctx) => {
      void ctx.run(chain(slow), (v) => v.save);
    }).run(attack());
    expect(value.save.total).toBe(12);
  });

  it('excludes any other action of its parent meanwhile', async () => {
    const pipeline = chain<Attack>(async (ctx) => {
      await Promise.all([
        ctx.run(chain(rollSave), (v) => v.save),
        ctx.run(chain(rollSave), (v) => v.save),
      ]);
    });
    expect(await caught(pipeline.run(attack()))).toMatchObject({
      message: 'Context used while a nested pipeline is running',
    });
  });

  it.each([
    ['a copy', (v: Attack) => ({ ...v.save })],
    ['nothing', () => undefined as unknown as Save],
  ])('refuses to work on %s', async (_, select) => {
    const pipeline = chain<Attack>(async (ctx) => {
      await ctx.run(chain(rollSave), select);
    });
    expect(await caught(pipeline.run(attack()))).toMatchObject({
      message: 'Nested pipeline cannot start',
    });
  });

  it('started with pipeline.run() is independent', async () => {
    const { value, journal } = await chain<Attack>(async (ctx) => {
      const other = await chain(rollSave).run(ctx.value.save);
      expect(other.value.total).toBe(12);
    }).run(attack());
    expect(value).toEqual(attack());
    expect(journal).toEqual([]);
  });
});

describe('recover', () => {
  const boom: Middleware<Attack> = async () => {
    throw new Error('boom');
  };

  it('undoes what failed and goes on', async () => {
    const { value, journal } = await chain<Attack>(
      add(1),
      async (ctx) => {
        const message = await ctx.recover(
          async () => {
            await ctx.next();
            return 'fine';
          },
          (error) => ((error as Error).cause as Error).message,
        );
        expect(message).toBe('boom');
        ctx.update((draft) => {
          draft.tags.push('recovered');
        });
      },
      add(5),
      boom,
    ).run(attack());
    expect(value).toMatchObject({ damage: 11, tags: ['fire', 'recovered'] });
    expect(labels(journal)).toEqual(['a', 'b']);
  });

  it('returns the result of its function when nothing fails', async () => {
    const handler = vi.fn();
    const { value } = await chain<Attack>(async (ctx) => {
      expect(await ctx.recover(() => 42, handler)).toBe(42);
      await ctx.recover(ctx.next, handler);
    }, add(1)).run(attack());
    expect(value.damage).toBe(11);
    expect(handler).not.toHaveBeenCalled();
  });

  it('gives the handler the very error that was thrown', async () => {
    const cause = new Error('mine');
    await chain<Attack>(async (ctx) => {
      await ctx.recover(
        () => {
          throw cause;
        },
        (error) => expect(error).toBe(cause),
      );
    }).run(attack());
  });

  it('covers a nested run, and what is not awaited', async () => {
    const failing = chain<Save>(rollSave, async () => {
      throw new Error('boom');
    });
    const handler = vi.fn();
    const { value } = await chain<Attack>(async (ctx) => {
      await ctx.recover(() => {
        void ctx.run(failing, (v) => v.save);
      }, handler);
    }).run(attack());
    expect(handler).toHaveBeenCalledOnce();
    expect(value).toEqual(attack());
  });

  it('fails when the handler does', async () => {
    const pipeline = chain<Attack>(async (ctx) => {
      void ctx.recover(ctx.next, () => {
        throw new Error('again');
      });
    }, boom);
    expect(await caught(pipeline.run(attack()))).toMatchObject({
      cause: { message: 'again' },
    });
  });

  it('runs once at a time in a middleware', async () => {
    const pipeline = chain<Attack>(async (ctx) => {
      await ctx.recover(
        () => ctx.recover(() => undefined, vi.fn()),
        (error) => {
          throw error;
        },
      );
    });
    expect(await caught(pipeline.run(attack()))).toMatchObject({
      message: 'recover() is already running in this middleware',
    });
  });
});

describe('the signal', () => {
  const forever = () => new Promise<never>(() => undefined);

  it('rejects the run at once, even if a middleware never ends', async () => {
    const controller = new AbortController();
    const run = chain<Attack>(add(1), async (ctx) => {
      expect(ctx.signal).toBe(controller.signal);
      await forever();
    }).run(attack(), { signal: controller.signal });
    setTimeout(() => controller.abort('closed'), 1);
    const error = await caught(run);
    expect(error).toBeInstanceOf(PipelineAbortError);
    expect(error).toMatchObject({ cause: 'closed', journal: [{ label: 'a' }] });
  });

  it('runs nothing when it is already aborted', async () => {
    const middleware = vi.fn(add(1));
    const run = chain(middleware).run(attack(), {
      signal: AbortSignal.abort(),
    });
    expect(await caught(run)).toBeInstanceOf(PipelineAbortError);
    expect(middleware).not.toHaveBeenCalled();
  });

  it('is not recovered, and stops what follows', async () => {
    const controller = new AbortController();
    const handler = vi.fn();
    const after = vi.fn(add(1));
    const done = vi.fn();
    const run = chain<Attack>(
      async (ctx) => {
        await ctx.recover(ctx.next, handler).finally(done);
      },
      async (ctx) => {
        controller.abort();
        await ctx.next();
      },
      after,
    ).run(attack(), { signal: controller.signal });
    expect(await caught(run)).toBeInstanceOf(PipelineAbortError);
    await vi.waitFor(() => expect(done).toHaveBeenCalled());
    expect(handler).not.toHaveBeenCalled();
    expect(after).not.toHaveBeenCalled();
  });

  it('has no effect once the run is over', async () => {
    const controller = new AbortController();
    const { value } = await chain(add(1)).run(attack(), {
      signal: controller.signal,
    });
    controller.abort();
    expect(value.damage).toBe(11);
  });
});
