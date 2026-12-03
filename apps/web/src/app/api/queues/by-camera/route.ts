import { Layer, ManagedRuntime } from 'effect'
import { NodeServices } from '@effect/platform-node'
import { UploadSessionRepositoryLayer } from '@blikka/kv-store'
import { SubmissionProcessorLayer } from '@blikka/uploads/submission-processor'
import { RealtimeEventsServiceLayer } from '@blikka/realtime'
import { queueConsumer } from '@/lib/vercel-queue'
import { processUploadJob } from '@/lib/by-camera-job'

export const runtime = 'nodejs'
export const maxDuration = 300
const jobRuntime = ManagedRuntime.make(
  Layer.mergeAll(
    SubmissionProcessorLayer,
    UploadSessionRepositoryLayer,
    RealtimeEventsServiceLayer,
  ).pipe(Layer.provide(NodeServices.layer)),
)

export const POST = queueConsumer((payload) => jobRuntime.runPromise(processUploadJob(payload)))
