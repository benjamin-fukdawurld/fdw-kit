import { EventBus, type EventOf } from '@fdw-kit/events';
import { Pipeline, defineOrders } from '@fdw-kit/pipeline';

// Every event, and its data.
interface ShopEvents {
  'stock.low': { left: number };
  'stock.received': { quantity: number };
}
interface Stock {
  left: number;
  // Recorded with the rest: undone with the rest.
  events: EventOf<ShopEvents>[];
}
type StockRefusal = { code: 'stock.sold-out' };

const order = defineOrders(['move', 'check']);

export default async function run(log: (line: string) => void) {
  let left = 5;
  const bus = new EventBus<ShopEvents>();

  const sale = new Pipeline<Stock & { sold: number }, StockRefusal>();
  sale.use({
    source: 'stock',
    order: order.move,
    middleware: async (ctx) => {
      ctx.update((stock) => {
        stock.left -= stock.sold;
        if (stock.left < 3) {
          stock.events.push({ name: 'stock.low', data: { left: stock.left } });
        }
      });
      await ctx.next();
    },
  });
  sale.use({
    source: 'stock',
    order: order.check,
    middleware: async (ctx) => {
      if (ctx.value.left < 0) ctx.refuse({ code: 'stock.sold-out' });
    },
  });

  const delivery = new Pipeline<Stock>();
  delivery.use({
    source: 'supplier',
    order: order.move,
    middleware: async (ctx) => {
      ctx.update((stock) => {
        stock.left += 10;
        stock.events.push({ name: 'stock.received', data: { quantity: 10 } });
      });
    },
  });

  // An independent run, started by the event of another one.
  bus.on('stock.low', async (data, token) => {
    log(`Low stock: ${data.left} left, ordering 10`);
    const { value } = await delivery.run({ left, events: [] });
    left = value.left;
    await token.emitAll(value.events);
  });
  bus.on('stock.received', ({ quantity }, { chain }) => {
    log(`${quantity} received, because of ${chain.join(' > ')}`);
  });

  for (const sold of [4, 50]) {
    const result = await sale.run({ left, events: [], sold });
    if (result.status === 'failure') {
      log(`${sold} refused: ${result.reason.code}, no event`);
    } else {
      // Commit first, emit next.
      left = result.value.left;
      await bus.emitAll(result.value.events);
      log(`${sold} sold, ${left} left once everything is over`);
    }
  }
}
