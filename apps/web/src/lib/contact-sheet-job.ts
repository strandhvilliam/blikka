import { Effect, Schema } from 'effect'
import { FinalizedEventSchema } from '@blikka/aws'
import { ContactSheetGenerator } from '@blikka/uploads/contact-sheet-generator'
import { RealtimeEventsService, getRealtimeChannelEnvironmentFromNodeEnv } from '@blikka/realtime'

/**
 * Generates and emails a participant's contact sheet once all submissions are processed.
 * `ContactSheetGenerator` skips single-photo (by-camera) sessions and already-completed sessions.
 */
export const processContactSheetJob = Effect.fn('processContactSheetJob')(function* (
  payload: unknown,
) {
  const input = yield* Schema.decodeUnknownEffect(FinalizedEventSchema)(payload)
  const generator = yield* ContactSheetGenerator
  const realtime = yield* RealtimeEventsService
  const environment = getRealtimeChannelEnvironmentFromNodeEnv(process.env.NODE_ENV)

  yield* realtime.withEventResult(generator.generate(input), {
    environment,
    domain: input.domain,
    reference: input.reference,
    eventKey: 'contact-sheet-generated',
  })
})
