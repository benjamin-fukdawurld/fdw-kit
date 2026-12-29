import { Order } from './types.js';

const STEP = 1000;

export function defineOrders<const K extends string>(
  names: readonly K[],
): Readonly<Record<K, Order>> {
  return Object.freeze(
    Object.fromEntries(
      names.map((name, index) => [name, (index * STEP) as Order]),
    ),
  ) as Readonly<Record<K, Order>>;
}

export function before(order: Order, offset = 1): Order {
  if (offset < 0) {
    throw new Error('Offset must be non-negative');
  }

  return (order - offset) as Order;
}

export function after(order: Order, offset = 1): Order {
  if (offset < 0) {
    throw new Error('Offset must be non-negative');
  }

  return (order + offset) as Order;
}
