import { describe, expect, it, vi } from 'vitest'
import { Effect } from 'effect'
import { ContactSheetGenerator } from '@blikka/uploads/contact-sheet-generator'
import { RealtimeEventsService } from '@blikka/realtime'
import { processContactSheetJob } from './contact-sheet-job'

describe('contact sheet queue processing', () => {
  it('invokes ContactSheetGenerator and wraps with contact-sheet-generated realtime event', async () => {
    const generate = vi.fn(() => Effect.void)
    const withEventResultCalls: unknown[] = []

    await Effect.runPromise(
      processContactSheetJob({
        domain: 'demo',
        reference: '0042',
        uploadSessionId: 'sess-1',
      }).pipe(
        Effect.provideService(ContactSheetGenerator, { generate }),
        Effect.provideService(RealtimeEventsService, {
          withEventResult: (effect, options) => {
            withEventResultCalls.push(options)
            return effect
          },
          emitEventResult: () => Effect.void,
          emitVotingVoteCast: () => Effect.void,
        }),
      ),
    )

    expect(generate).toHaveBeenCalledWith({
      domain: 'demo',
      reference: '0042',
      uploadSessionId: 'sess-1',
    })
    expect(withEventResultCalls).toEqual([
      expect.objectContaining({
        domain: 'demo',
        reference: '0042',
        eventKey: 'contact-sheet-generated',
      }),
    ])
  })
})
