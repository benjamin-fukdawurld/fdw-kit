import { Pipeline, defineOrders } from '@fdw-kit/pipeline';

interface Quote {
  price: number;
}

export default async function run(log: (line: string) => void) {
  const order = defineOrders(['discount', 'tax']);
  const pipeline = new Pipeline<Quote>();

  // Registered first, executed last: the order decides.
  pipeline.use({
    label: 'Tax (20 %)',
    source: 'tax',
    order: order.tax,
    middleware: async (ctx) => {
      ctx.update((quote) => {
        quote.price += quote.price * 0.2;
      });
      await ctx.next();
    },
  });
  pipeline.use({
    label: 'Loyalty discount',
    source: 'loyalty',
    order: order.discount,
    middleware: async (ctx) => {
      ctx.update((quote) => {
        quote.price -= 10;
      });
      await ctx.next();
    },
  });

  const input: Quote = { price: 100 };
  const { value, journal } = await pipeline.run(input);

  for (const { label, patches } of journal) {
    log(`${label}: price = ${patches[0].value}`);
  }
  log(`Result: ${value.price}`);
  log(`Input, untouched: ${input.price}`);
}
