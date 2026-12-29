import { EventBus, type EventError } from '@fdw-kit/events';

interface MirrorEvents {
  'left.changed': { value: number };
  'right.changed': { value: number };
}

export default async function run(log: (line: string) => void) {
  const bus = new EventBus<MirrorEvents>({ maxDepth: 3 });
  bus.on('left.changed', async ({ value }, token) => {
    log(`left = ${value}`);
    await token.emit('right.changed', { value });
  });
  // Each side updates the other, forever.
  const offRight = bus.on('right.changed', async ({ value }, token) => {
    log(`right = ${value}`);
    await token.emit('left.changed', { value });
  });

  // `emit` only rejects with an `EventError`.
  const report = ({ message, chain }: EventError) => {
    log(message);
    log(`Because of: ${chain.join(' > ')}`);
  };
  await bus.emit('left.changed', { value: 1 }).catch(report);

  // Unsubscribe the culprit; now a listener that throws.
  offRight();
  bus.on('right.changed', () => {
    throw new Error('right is locked');
  });
  await bus.emit('left.changed', { value: 2 }).catch(report);
}
