/** A listener threw (see `cause`), or an event was emitted wrongly. */
export class EventError extends Error {
  /** The names of the events that led to the error, the last one at fault. */
  readonly chain: readonly string[];

  constructor(
    message: string,
    { chain, cause }: { chain: readonly string[]; cause?: unknown },
  ) {
    super(message, { cause });
    this.name = 'EventError';
    this.chain = chain;
  }
}

/** Too many events followed from one another: most likely a loop. */
export class EventDepthError extends EventError {
  constructor(maxDepth: number, chain: readonly string[]) {
    super(`More than ${maxDepth} chained events`, { chain });
    this.name = 'EventDepthError';
  }
}
