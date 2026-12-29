import checkout from './checkout.js';
import fallback from './fallback.js';
import price from './price.js';
import refused from './refused.js';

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
});
