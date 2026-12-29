import { InvariantViolationError } from './errors.js';
import { PipelineContext } from './PipelineContext.js';
import { Invariant, JournalEntry, DeepReadonly } from './types.js';

export class PipelineValidator<C> {
  readonly invariants: Invariant<C>[];
  readonly ctx: PipelineContext<C>;

  constructor(invariants: Invariant<C>[], ctx: PipelineContext<C>) {
    this.invariants = invariants;
    this.ctx = ctx;
  }

  validate(context: C, journal: DeepReadonly<JournalEntry<C>[]>) {
    for (const invariant of this.invariants) {
      let errorMessage: string | null = null;
      try {
        errorMessage = invariant(context);
      } catch (error) {
        const e = new InvariantViolationError(`Invariant check failed`, {
          journal,
          cause: error,
        });
        this.ctx.fail(e);
      }

      if (errorMessage !== null) {
        this.ctx.fail(
          new InvariantViolationError(`Invariant violated: ${errorMessage}`, {
            journal,
          }),
        );
      }
    }
  }
}
