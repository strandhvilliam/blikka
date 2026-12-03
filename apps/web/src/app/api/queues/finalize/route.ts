import { Layer, ManagedRuntime } from 'effect'
import { NodeServices } from '@effect/platform-node'
import { UploadFinalizerLayer } from '@blikka/uploads/participant-finalizer'
import { ValidationRunnerLayer } from '@blikka/uploads/validation-runner'
import { RealtimeEventsServiceLayer } from '@blikka/realtime'
import { queueConsumer } from '@/lib/vercel-queue'
import { processFinalizeJob } from '@/lib/finalize-job'

export const runtime = 'nodejs'
export const maxDuration = 120

const jobRuntime = ManagedRuntime.make(
  Layer.mergeAll(
    UploadFinalizerLayer,
    ValidationRunnerLayer,
    RealtimeEventsServiceLayer,
  ).pipe(Layer.provide(NodeServices.layer)),
)

export const POST = queueConsumer(
  (payload) => jobRuntime.runPromise(processFinalizeJob(payload)),
  { visibilityTimeoutSeconds: 150 },
)
