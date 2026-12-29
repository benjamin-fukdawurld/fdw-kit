import { type Draft } from 'immer';
import { after, before, defineOrders } from './order.js';
import { Pipeline } from './pipeline.js';
import { MiddlewareConfig } from './types.js';
import {
  PipelineError,
  MiddlewareError,
  InvariantViolationError,
} from './errors.js';

const order = defineOrders(['first', 'second', 'third', 'fourth']);

describe('pipeline', () => {
  it('should register middlewares in correct order', async () => {
    const pipeline = new Pipeline();
    pipeline.use({
      middleware: async () => undefined,
      source: 'a',
      order: after(order.first),
    });
    pipeline.use({
      middleware: async () => undefined,
      source: 'b',
      order: before(order.first),
    });
    pipeline.use({
      middleware: async () => undefined,
      source: 'c',
      order: order.first,
    });
    pipeline.use({
      middleware: async () => undefined,
      source: 'd',
      order: order.second,
    });

    expect(pipeline.middlewares.map((m) => m.source)).toEqual([
      'b',
      'c',
      'a',
      'd',
    ]);
  });

  it('should remove middlewares', async () => {
    const pipeline = new Pipeline();
    const toDelete = {
      middleware: async () => undefined,
      source: 'a',
      order: after(order.first),
    };
    pipeline.use(toDelete);
    pipeline.use({
      middleware: async () => undefined,
      source: 'b',
      order: before(order.first),
    });
    pipeline.use({
      middleware: async () => undefined,
      source: 'c',
      order: order.first,
    });
    pipeline.use({
      middleware: async () => undefined,
      source: 'd',
      order: order.second,
    });

    expect(pipeline.remove(toDelete)).toBe(1);

    expect(pipeline.middlewares.map((m) => m.source)).toEqual(['b', 'c', 'd']);
  });

  it('should remove middlewares by source', async () => {
    const pipeline = new Pipeline();
    pipeline.use({
      middleware: async () => undefined,
      source: 'a',
      order: after(order.first),
    });
    pipeline.use({
      middleware: async () => undefined,
      source: 'b',
      order: before(order.first),
    });
    pipeline.use({
      middleware: async () => undefined,
      source: 'c',
      order: order.first,
    });
    pipeline.use({
      middleware: async () => undefined,
      source: 'c',
      order: order.second,
    });
    expect(pipeline.removeBySource('c')).toBe(2);
    expect(pipeline.middlewares.map((m) => m.source)).toEqual(['b', 'a']);
  });

  it('should update context correctly', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 0 };
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value += 1;
        });
        await ctx.next();
      },
      source: 'a',
      order: order.first,
    });
    const result = await pipeline.run(context);
    expect(context.value).toBe(0);
    expect(result.value.value).toBe(1);
  });

  it('should execute middlewares in order', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 0 };
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value += 1;
        });
        await ctx.next();
      },
      source: 'a',
      order: before(order.first),
    });
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value *= 2;
        });
        await ctx.next();
      },
      source: 'a',
      order: before(order.first),
    });
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value /= 2;
        });
        await ctx.next();
      },
      source: 'a',
      order: after(order.first),
    });
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value -= 1;
        });
        await ctx.next();
      },
      source: 'a',
      order: order.first,
    });

    const result = await pipeline.run(context);
    expect(context.value).toBe(0);
    expect(result.value.value).toBeCloseTo(0.5);
  });

  it('should end if middleware does not call next', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 0 };
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value += 1;
        });
        await ctx.next();
      },
      source: 'a',
      order: before(order.first),
    });
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value *= 2;
        });
        await ctx.next();
      },
      source: 'a',
      order: before(order.first),
    });
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value /= 2;
        });
        await ctx.next();
      },
      source: 'a',
      order: after(order.first),
    });
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value -= 1;
        });
      },
      source: 'a',
      order: order.first,
    });

    const result = await pipeline.run(context);
    expect(context.value).toBe(0);
    expect(result.value.value).toBeCloseTo(1);
  });

  it('should throw if middleware fails', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 0 };
    pipeline.use({
      middleware: () => {
        throw new Error('Middleware failed');
      },
      source: 'a',
      order: order.first,
    });
    await expect(async () => pipeline.run(context)).rejects.toThrow(
      'Middleware failed',
    );
  });

  it('should throw if middleware calls next multiple times', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 0 };
    const failingMiddleware: MiddlewareConfig<{ value: number }> = {
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value += 1;
        });
        await ctx.next();
        await ctx.next();
      },
      source: 'a',
      order: order.first,
    };
    pipeline.use(failingMiddleware);
    await expect(async () => pipeline.run(context)).rejects.toThrow(
      'Middleware called next multiple times',
    );
    try {
      await pipeline.run(context);
    } catch (e) {
      expect(e).toBeInstanceOf(PipelineError<{ value: number }>);
      expect((e as PipelineError<{ value: number }>).source).toBe(
        failingMiddleware,
      );
    }
  });

  it('should provide the failing middleware in exception', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 0 };
    const failingMiddleware: MiddlewareConfig<{ value: number }> = {
      middleware: async (ctx) => {
        throw new MiddlewareError('Middleware failed', {
          source: failingMiddleware,
          journal: ctx.journal,
        });
      },
      source: 'a',
      order: order.first,
    };
    pipeline.use(failingMiddleware);
    try {
      await pipeline.run(context);
    } catch (e) {
      expect(e).toBeInstanceOf(MiddlewareError<{ value: number }>);
      expect((e as MiddlewareError<{ value: number }>).source).toBe(
        failingMiddleware,
      );
    }
  });

  it('should ignore new middlewares added during execution', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 0 };
    let resolver!: () => void;
    const p = new Promise<void>((resolve) => {
      resolver = resolve;
    });

    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value += 1;
        });
        await ctx.next();
      },
      source: 'a',
      order: order.first,
    });
    pipeline.use({
      middleware: async (ctx) => {
        await p;
        await ctx.next();
      },
      source: 'a',
      order: order.second,
    });
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value *= 2;
        });
        await ctx.next();
      },
      source: 'a',
      order: order.third,
    });

    const run = pipeline.run(context);
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value *= -1;
        });
        await ctx.next();
      },
      source: 'a',
      order: after(order.second),
    });

    resolver();

    const result = await run;
    expect(context.value).toBe(0);
    expect(result.value.value).toBeCloseTo(2);
  });

  it('should throw when invariants are violated', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 1 };
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value *= -1;
        });
        await ctx.next();
      },
      source: 'a',
      order: order.first,
    });
    const invariant = (ctx: { value: number }) =>
      ctx.value !== 1 ? 'Value must be 1' : null;

    try {
      await pipeline.run(context, { invariants: [invariant] });
    } catch (e) {
      expect(e).toBeInstanceOf(InvariantViolationError);
      expect(
        (e as InvariantViolationError<{ value: number }>).journal,
      ).toHaveLength(1);
      expect((e as InvariantViolationError<{ value: number }>).message).toBe(
        'Invariant violated: Value must be 1',
      );
    }
  });

  it('should wait for asynchronous middlewares to complete', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 0 };
    let resolver!: () => void;
    const p = new Promise<void>((resolve) => {
      resolver = resolve;
    });

    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value += 1;
        });
        await ctx.next();
      },
      source: 'a',
      order: order.first,
    });
    pipeline.use({
      middleware: async (ctx) => {
        await p;
        await ctx.next();
      },
      source: 'a',
      order: order.second,
    });

    const onResolved = vi.fn((result) => result);

    const run = pipeline.run(context).then(onResolved);
    expect(onResolved).not.toHaveBeenCalled();

    resolver();
    const result = await run;
    expect(onResolved).toHaveBeenCalled();
    expect(context.value).toBe(0);
    expect(result.value.value).toBe(1);
  });

  it('should run again after a failure', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const invariant = ({ value }: { value: number }) =>
      value < 0 ? 'Value must be positive' : null;

    await expect(
      pipeline.run({ value: -1 }, { invariants: [invariant] }),
    ).rejects.toThrow(InvariantViolationError);

    const result = await pipeline.run(
      { value: 1 },
      { invariants: [invariant] },
    );
    expect(result.value).toEqual({ value: 1 });
  });

  it('should refuse to run while it is already running', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    pipeline.use({
      middleware: async (ctx) => {
        await expect(pipeline.run({ value: 1 })).rejects.toThrow(
          'Pipeline is already running',
        );
        await ctx.next();
      },
      source: 'a',
      order: order.first,
    });

    const result = await pipeline.run({ value: 0 });
    expect(result.value).toEqual({ value: 0 });
  });

  it('should stop calling middlewares once aborted', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const second = vi.fn(async () => undefined);
    pipeline.use({
      middleware: async (ctx) => {
        expect(pipeline.abort()?.aborted).toBe(true);
        await ctx.next();
      },
      source: 'a',
      order: order.first,
    });
    pipeline.use({ middleware: second, source: 'b', order: order.second });

    await pipeline.run({ value: 0 });
    expect(second).not.toHaveBeenCalled();
    expect(pipeline.abort()).toBeUndefined();
  });
});
