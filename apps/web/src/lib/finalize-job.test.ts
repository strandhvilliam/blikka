import { describe, expect, it, vi } from 'vitest'
import { Effect } from 'effect'
import { UploadFinalizer } from '@blikka/uploads/participant-finalizer'
import {
  ValidationRunner,
  ValidationRunnerInvalidDataError,
} from '@blikka/uploads/validation-runner'
import { RealtimeEventsService } from '@blikka/realtime'
import { processFinalizeJob } from './finalize-job'

function harness({ failValidationOnce = false, changedToVerified = true } = {}) {
  const stages: string[] = []
  let failedOnce = false

  const finalize = vi.fn(() =>
    Effect.sync(() => {
      stages.push('finalize')
      return { changed: true, changedToVerified: false, status: 'completed' as const }
    }),
  )
  const execute = vi.fn(() =>
    Effect.gen(function* () {
      stages.push('validate')
      if (failValidationOnce && !failedOnce) {
        failedOnce = true
        return yield* Effect.fail(
          new ValidationRunnerInvalidDataError({ message: 'transient validation failure' }),
        )
      }
      return {
        changed: changedToVerified,
        changedToVerified,
        status: changedToVerified ? ('verified' as const) : ('completed' as const),
      }
    }),
  )
  const emit = vi.fn(() => Effect.void)

  const run = () =>
    Effect.runPromise(
      processFinalizeJob({
        domain: 'demo',
        reference: '0042',
        uploadSessionId: 'sess-1',
      }).pipe(
        Effect.provideService(UploadFinalizer, { finalize }),
        Effect.provideService(ValidationRunner, { execute }),
        Effect.provideService(RealtimeEventsService, {
          withEventResult: (effect) => effect,
          emitEventResult: emit,
          emitVotingVoteCast: () => Effect.void,
        }),
      ),
    )

  return { run, stages, finalize, execute, emit }
}

describe('finalize queue processing', () => {
  it('runs finalization and validation and emits participant-verified when auto-verified', async () => {
    const h = harness({ changedToVerified: true })
    await h.run()
    expect(h.stages).toEqual(['finalize', 'validate'])
    expect(h.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        domain: 'demo',
        reference: '0042',
        eventKey: 'participant-verified',
      }),
    )
  })

  it('does not emit participant-verified when participant stays completed', async () => {
    const h = harness({ changedToVerified: false })
    await h.run()
    expect(h.stages).toEqual(['finalize', 'validate'])
    expect(h.emit).not.toHaveBeenCalled()
  })

  it('retries cleanly when validation fails transiently', async () => {
    const h = harness({ failValidationOnce: true })
    await expect(h.run()).rejects.toThrow('transient validation failure')
    await h.run()
    expect(h.stages).toEqual(['finalize', 'validate', 'finalize', 'validate'])
    expect(h.emit).toHaveBeenCalledTimes(1)
  })
})
