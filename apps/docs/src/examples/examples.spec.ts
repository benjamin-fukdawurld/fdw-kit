import checkout from './checkout.js';
import fallback from './fallback.js';
import loop from './loop.js';
import price from './price.js';
import refused from './refused.js';
import restock from './restock.js';

/** What the live examples of the tutorials print. */
async function output(run: (log: (line: string) => void) => Promise<void>) {
  const lines: string[] = [];
  await run((line) => lines.push(line));
  return lines;
}

describe('the live examples', () => {
  it('price: applies the discount then the tax', async () => {
    expect(await output(price)).toEqual([
      'Loyalty discount: price = 90',
      'Tax (20 %): price = 108',
      'Result: 108',
      'Input, untouched: 100',
    ]);
  });

  it('refused: applies nothing when an invariant is violated', async () => {
    expect(await output(refused)).toEqual([
      'Invariant violated: the price is -50',
      'Because of: Voucher',
      'Input, untouched: 100',
      'Without the voucher: 100',
    ]);
  });

  it('checkout: reserves in the same transaction, or refuses', async () => {
    expect(await output(checkout)).toEqual([
      '2 bought for 20, 1 left',
      'Because of: Reserve 2, Price',
      '5 refused: stock.sold-out, 2 missing',
    ]);
  });

  it('fallback: recovers from an error, then gives up on abort', async () => {
    expect(await output(fallback)).toEqual([
      'Rate unavailable, back to 100',
      'Price: 200',
      'Pipeline aborted: window closed',
    ]);
  });

  it('restock: emits after the commit, and nothing when refused', async () => {
    expect(await output(restock)).toEqual([
      'Low stock: 1 left, ordering 10',
      '10 received, because of stock.low > stock.received',
      '4 sold, 11 left once everything is over',
      '50 refused: stock.sold-out, no event',
    ]);
  });

  it('loop: stops at the maximum depth, then at an error', async () => {
    expect(await output(loop)).toEqual([
      'left = 1',
      'right = 1',
      'left = 1',
      'More than 3 chained events',
      'Because of: left.changed > right.changed > left.changed > right.changed',
      'left = 2',
      'A listener of "right.changed" failed',
      'Because of: left.changed > right.changed',
    ]);
  });
});
