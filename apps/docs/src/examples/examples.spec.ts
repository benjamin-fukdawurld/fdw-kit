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
});
