import { DeepReadonly, JournalEntry, MiddlewareConfig } from './types.js';

export class MiddlewareError<C> extends Error {
  readonly source: MiddlewareConfig<C>;
  readonly journal: DeepReadonly<JournalEntry<C>[]>;

  constructor(
    message: string,
    {
      source,
      journal,
      cause,
    }: {
      source: MiddlewareConfig<C>;
      journal: DeepReadonly<JournalEntry<C>[]>;
      cause?: unknown;
    },
  ) {
    super(message, { cause });
    this.name = 'MiddlewareError';
    this.source = source;
    this.journal = journal;
  }
}

export class PipelineError<C> extends Error {
  readonly source?: MiddlewareConfig<C>;
  readonly journal: DeepReadonly<JournalEntry<C>[]>;

  constructor(
    message: string,
    {
      source,
      journal,
      cause,
    }: {
      source?: MiddlewareConfig<C>;
      journal: DeepReadonly<JournalEntry<C>[]>;
      cause?: unknown;
    },
  ) {
    super(message, { cause });
    this.name = 'PipelineError';
    this.source = source;
    this.journal = journal;
  }
}

export class InvariantViolationError<C> extends Error {
  readonly journal: DeepReadonly<JournalEntry<C>[]>;

  constructor(
    message: string,
    {
      journal,
      cause,
    }: { journal: DeepReadonly<JournalEntry<C>[]>; cause?: unknown },
  ) {
    super(message, { cause });
    this.name = 'InvariantViolationError';
    this.journal = journal;
  }
}
