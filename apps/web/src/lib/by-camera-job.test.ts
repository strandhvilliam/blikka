import { describe, expect, it, vi } from 'vitest'
import { Effect, Option } from 'effect'
import { UploadSessionRepository } from '@blikka/kv-store'
import { SubmissionProcessor } from '@blikka/uploads/submission-processor'
import { RealtimeEventsService } from '@blikka/realtime'
import { processUploadJob } from './by-camera-job'

const key = 'demo/ABC/03/photo.jpg'

function harness({ stale = false, expectedCount = 1 } = {}) {
  const process = vi.fn(() => Effect.void)
  const emit = vi.fn(() => Effect.void)
  const withEventResultCalls: unknown[] = []

  const run = (keys = [key]) =>
    Effect.runPromise(
      processUploadJob({ submissionKeys: keys }).pipe(
        Effect.provideService(UploadSessionRepository, {
          getSubmissionState: () =>
            Effect.succeed(
              Option.some({ key: stale ? 'old-key' : key, uploadSessionId: 'current' }),
            ),
          getParticipantState: () =>
            Effect.succeed(Option.some({ uploadSessionId: 'current', expectedCount })),
        } as unknown as UploadSessionRepository['Service']),
        Effect.provideService(SubmissionProcessor, { process }),
        Effect.provideService(RealtimeEventsService, {
          withEventResult: (effect, options) => {
            withEventResultCalls.push(options)
            return effect
          },
          emitEventResult: emit,
          emitVotingVoteCast: () => Effect.void,
        }),
      ),
    )

  return { run, process, withEventResultCalls }
}

describe('upload queue processing', () => {
  it('processes a single-photo by-camera upload and emits submission-processed', async () => {
    const h = harness({ expectedCount: 1 })
    await h.run()
    expect(h.process).toHaveBeenCalledWith({
      domain: 'demo',
      reference: 'ABC',
      orderIndex: 2,
      fileName: 'photo.jpg',
      key,
    })
    expect(h.withEventResultCalls).toEqual([
      expect.objectContaining({
        domain: 'demo',
        reference: 'ABC',
        eventKey: 'submission-processed',
        metadata: { orderIndex: 2 },
      }),
    ])
  })

  it('processes multi-photo marathon uploads', async () => {
    const h = harness({ expectedCount: 24 })
    await h.run()
    expect(h.process).toHaveBeenCalledTimes(1)
    expect(h.process).toHaveBeenCalledWith({
      domain: 'demo',
      reference: 'ABC',
      orderIndex: 2,
      fileName: 'photo.jpg',
      key,
    })
  })

  it('drops a replaced upload before touching artifacts', async () => {
    const h = harness({ stale: true })
    await h.run()
    expect(h.process).not.toHaveBeenCalled()
  })

  it('fails on malformed submission keys', async () => {
    const h = harness()
    await expect(h.run(['bad-key'])).rejects.toThrow('Invalid submission key')
    expect(h.process).not.toHaveBeenCalled()
  })
})
