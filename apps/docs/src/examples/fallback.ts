import { Pipeline, PipelineAbortError, defineOrders } from '@fdw-kit/pipeline';

interface Quote {
  price: number;
}

const order = defineOrders(['guard', 'rate', 'approval']);

export default async function run(log: (line: string) => void) {
  const pipeline = new Pipeline<Quote>();
  pipeline.use({
    label: 'Default rate',
    source: 'guard',
    order: order.guard,
    middleware: async (ctx) => {
      await ctx.recover(ctx.next, () => {
        // What the failed middlewares had changed is undone.
        log(`Rate unavailable, back to ${ctx.value.price}`);
        ctx.update((quote) => {
          quote.price *= 2;
        });
      });
    },
  });
  const removeRate = pipeline.use({
    label: 'Live rate',
    source: 'rate',
    order: order.rate,
    middleware: async (ctx) => {
      ctx.update((quote) => {
        quote.price = 0;
      });
      throw new Error('The service is down');
    },
  });

  const { value } = await pipeline.run({ price: 100 });
  log(`Price: ${value.price}`);

  // Now wait for an approval that never comes.
  removeRate();
  pipeline.use({
    label: 'Approval',
    source: 'approval',
    order: order.approval,
    middleware: () => new Promise<void>(() => undefined),
  });
  const controller = new AbortController();
  setTimeout(() => controller.abort('window closed'), 10);
  try {
    await pipeline.run({ price: 100 }, { signal: controller.signal });
  } catch (error) {
    if (!(error instanceof PipelineAbortError)) throw error;
    log(`${error.message}: ${error.cause}`);
  }
}
