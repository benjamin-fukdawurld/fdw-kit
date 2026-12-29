import { Pipeline, defineOrders } from '@fdw-kit/pipeline';

interface Stock {
  left: number;
}
interface Cart {
  quantity: number;
  total: number;
  stock: Stock;
}
type StockRefusal = { code: 'stock.sold-out'; detail: { missing: number } };

const order = defineOrders(['reserve', 'price']);

// A pipeline of its own: it only knows the stock.
function reservation(quantity: number) {
  const pipeline = new Pipeline<Stock, StockRefusal>();
  pipeline.use({
    label: `Reserve ${quantity}`,
    source: 'stock',
    order: order.reserve,
    middleware: async (ctx) => {
      ctx.update((stock) => {
        stock.left -= quantity;
      });
      const { left } = ctx.value;
      if (left < 0) {
        ctx.refuse({ code: 'stock.sold-out', detail: { missing: -left } });
      }
      await ctx.next();
    },
  });
  return pipeline;
}

export default async function run(log: (line: string) => void) {
  const checkout = new Pipeline<Cart, StockRefusal>();
  checkout.use({
    label: 'Reservation',
    source: 'checkout',
    order: order.reserve,
    middleware: async (ctx) => {
      // Same transaction, on a part of the cart.
      const reserved = await ctx.run(
        reservation(ctx.value.quantity),
        (cart) => cart.stock,
      );
      if (reserved.status === 'failure') ctx.refuse(reserved.reason);
      await ctx.next();
    },
  });
  checkout.use({
    label: 'Price',
    source: 'checkout',
    order: order.price,
    middleware: async (ctx) => {
      ctx.update((cart) => {
        cart.total = cart.quantity * 10;
      });
      await ctx.next();
    },
  });

  for (const quantity of [2, 5]) {
    const result = await checkout.run({
      quantity,
      total: 0,
      stock: { left: 3 },
    });
    if (result.status === 'success') {
      const { total, stock } = result.value;
      log(`${quantity} bought for ${total}, ${stock.left} left`);
      log(`Because of: ${result.journal.map((e) => e.label).join(', ')}`);
    } else {
      const { code, detail } = result.reason;
      log(`${quantity} refused: ${code}, ${detail.missing} missing`);
    }
  }
}
