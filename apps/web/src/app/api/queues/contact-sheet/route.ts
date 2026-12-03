import { Layer, ManagedRuntime } from 'effect'
import { NodeServices } from '@effect/platform-node'
import { ContactSheetGeneratorLayer } from '@blikka/uploads/contact-sheet-generator'
import { RealtimeEventsServiceLayer } from '@blikka/realtime'
import { queueConsumer } from '@/lib/vercel-queue'
import { processContactSheetJob } from '@/lib/contact-sheet-job'

export const runtime = 'nodejs'
export const maxDuration = 300

const jobRuntime = ManagedRuntime.make(
  Layer.mergeAll(ContactSheetGeneratorLayer, RealtimeEventsServiceLayer).pipe(
    Layer.provide(NodeServices.layer),
  ),
)

export const POST = queueConsumer((payload) =>
  jobRuntime.runPromise(processContactSheetJob(payload)),
)
