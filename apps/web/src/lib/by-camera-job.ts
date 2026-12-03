import { Effect, Option, Schema } from 'effect'
import { UploadSessionRepository } from '@blikka/kv-store'
import { SubmissionProcessor } from '@blikka/uploads/submission-processor'
import { RealtimeEventsService, getRealtimeChannelEnvironmentFromNodeEnv } from '@blikka/realtime'

export const UploadJobSchema = Schema.Struct({ submissionKeys: Schema.Array(Schema.String) })

/**
 * Processes one or more uploaded submission keys (both by-camera and classic marathon sessions).
 * When the last expected photo for a session finishes, `SubmissionProcessor` atomically claims
 * finalization and publishes to `marathon-finalize` and `marathon-contact-sheet` via `BusService`.
 */
export const processUploadJob = Effect.fn('processUploadJob')(function* (payload: unknown) {
  const { submissionKeys } = yield* Schema.decodeUnknownEffect(UploadJobSchema)(payload)
  const kv = yield* UploadSessionRepository
  const processor = yield* SubmissionProcessor
  const realtime = yield* RealtimeEventsService
  const environment = getRealtimeChannelEnvironmentFromNodeEnv(process.env.NODE_ENV)

  for (const key of submissionKeys) {
    const parts = key.split('/')
    const [domain, reference, index, fileName] = parts
    if (
      parts.length !== 4 ||
      !domain ||
      !reference ||
      !fileName ||
      !index ||
      !/^\d+$/.test(index) ||
      Number(index) < 1
    ) {
      return yield* Effect.fail(new Error('Invalid submission key'))
    }
    const orderIndex = Number(index) - 1
    const submission = yield* kv.getSubmissionState(domain, reference, orderIndex)
    const participant = yield* kv.getParticipantState(domain, reference)
    if (
      Option.isNone(submission) ||
      Option.isNone(participant) ||
      submission.value.key !== key ||
      submission.value.uploadSessionId !== participant.value.uploadSessionId
    ) {
      continue
    }

    yield* realtime.withEventResult(
      processor.process({ domain, reference, orderIndex, fileName, key }),
      {
        environment,
        domain,
        reference,
        eventKey: 'submission-processed',
        metadata: { orderIndex },
      },
    )
  }
})

/** Alias kept for backwards compatibility with existing imports. */
export const processByCameraJob = processUploadJob
