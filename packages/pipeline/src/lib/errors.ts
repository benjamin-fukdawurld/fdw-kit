import type { Journal, MiddlewareConfig, Refusal } from './types.js';

/** A middleware threw (see `cause`), or misused its context. */
export class PipelineError<C> extends Error {
  readonly source?: MiddlewareConfig<C, Refusal>;
  readonly journal: Journal;

  constructor(
    message: string,
    {
      source,
      journal,
      cause,
    }: {
      source?: MiddlewareConfig<C, Refusal>;
      journal: Journal;
      cause?: unknown;
    },
  ) {
    super(message, { cause });
    this.name = 'PipelineError';
    this.source = source;
    this.journal = journal;
  }
}

/** The function given to `update` threw. */
export class MiddlewareError<C> extends Error {
  readonly source: MiddlewareConfig<C, Refusal>;
  readonly journal: Journal;

  constructor(
    message: string,
    {
      source,
      journal,
      cause,
    }: {
      source: MiddlewareConfig<C, Refusal>;
      journal: Journal;
      cause?: unknown;
    },
  ) {
    super(message, { cause });
    this.name = 'MiddlewareError';
    this.source = source;
    this.journal = journal;
  }
}

/** An invariant refused the final value, or threw (see `cause`). */
export class InvariantViolationError extends Error {
  readonly journal: Journal;

  constructor(
    message: string,
    { journal, cause }: { journal: Journal; cause?: unknown },
  ) {
    super(message, { cause });
    this.name = 'InvariantViolationError';
    this.journal = journal;
  }
}

/** The signal of the run was aborted; `cause` is its reason. */
export class PipelineAbortError extends Error {
  readonly journal: Journal;

  constructor({ journal, cause }: { journal: Journal; cause?: unknown }) {
    super('Pipeline aborted', { cause });
    this.name = 'PipelineAbortError';
    this.journal = journal;
  }
}
