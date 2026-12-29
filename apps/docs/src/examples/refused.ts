import {
  InvariantViolationError,
  Pipeline,
  defineOrders,
} from '@fdw-kit/pipeline';

interface Quote {
  price: number;
}

const neverNegative = ({ price }: Quote) =>
  price < 0 ? `the price is ${price}` : null;

export default async function run(log: (line: string) => void) {
  const order = defineOrders(['discount']);
  const pipeline = new Pipeline<Quote>();
  pipeline.use({
    label: 'Voucher',
    source: 'voucher',
    order: order.discount,
    middleware: async (ctx) => {
      ctx.update((quote) => {
        quote.price -= 150;
      });
      await ctx.next();
    },
  });

  const input: Quote = { price: 100 };
  try {
    await pipeline.run(input, { invariants: [neverNegative] });
  } catch (error) {
    if (!(error instanceof InvariantViolationError)) throw error;
    log(error.message);
    log(`Because of: ${error.journal.map((e) => e.label).join(', ')}`);
  }
  log(`Input, untouched: ${input.price}`);

  // Remove everything the voucher registered: the pipeline runs again.
  pipeline.removeBySource('voucher');
  const { value } = await pipeline.run(input, { invariants: [neverNegative] });
  log(`Without the voucher: ${value.price}`);
}
