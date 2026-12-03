import { Effect, Schema } from 'effect'
import { FinalizedEventSchema } from '@blikka/aws'
import { UploadFinalizer } from '@blikka/uploads/participant-finalizer'
import { ValidationRunner } from '@blikka/uploads/validation-runner'
import { RealtimeEventsService, getRealtimeChannelEnvironmentFromNodeEnv } from '@blikka/realtime'

/**
 * Runs DB finalization and validation rules for a finalized upload session (both classic marathon
 * and by-camera). Both stages are idempotent per `uploadSessionId`, so retries safely recover if
 * either stage fails transiently.
 */
export const processFinalizeJob = Effect.fn('processFinalizeJob')(function* (payload: unknown) {
  const input = yield* Schema.decodeUnknownEffect(FinalizedEventSchema)(payload)
  const finalizer = yield* UploadFinalizer
  const validation = yield* ValidationRunner
  const realtime = yield* RealtimeEventsService
  const environment = getRealtimeChannelEnvironmentFromNodeEnv(process.env.NODE_ENV)
  const target = { environment, domain: input.domain, reference: input.reference }

  const finalized = yield* realtime.withEventResult(finalizer.finalize(input), {
    ...target,
    eventKey: 'participant-finalized',
  })
  const validated = yield* realtime.withEventResult(validation.execute(input), {
    ...target,
    eventKey: 'participant-validated',
  })

  if (finalized.changedToVerified || validated.changedToVerified) {
    yield* realtime.emitEventResult({
      ...target,
      eventKey: 'participant-verified',
      outcome: 'success',
      timestamp: Date.now(),
      channels: 'participant',
    })
  }
})
