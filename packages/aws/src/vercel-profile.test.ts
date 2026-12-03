import { afterEach, expect, it, vi } from 'vitest'
import { Effect, Layer } from 'effect'

const { queueSend } = vi.hoisted(() => ({
  queueSend: vi.fn().mockResolvedValue({ messageId: 'msg-1' }),
}))
vi.mock('@vercel/queue', () => ({ send: queueSend }))

afterEach(() => {
  queueSend.mockClear()
  vi.unstubAllEnvs()
  vi.resetModules()
})

it('constructs all selected infrastructure layers without AWS credentials or region', async () => {
  vi.stubEnv('DEPLOYMENT_PROFILE', 'vercel')
  vi.stubEnv('SMS_PROVIDER', 'twilio')
  vi.stubEnv('AWS_REGION', undefined)
  vi.stubEnv('AWS_ACCESS_KEY_ID', undefined)
  vi.stubEnv('AWS_SECRET_ACCESS_KEY', undefined)
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test-token')
  vi.stubEnv('BLOB_CALLBACK_ORIGIN', 'https://blikka.app')
  vi.stubEnv('NEXT_PUBLIC_BLOB_BASE_URL', 'https://test.public.blob.vercel-storage.com')
  vi.stubEnv('SUBMISSIONS_BUCKET_NAME', 'submissions')
  vi.stubEnv('THUMBNAILS_BUCKET_NAME', 'thumbnails')
  vi.resetModules()
  const aws = await import('./index')
  const layer = Layer.mergeAll(
    aws.S3ServiceLayer,
    aws.SQSServiceLayer,
    aws.SMSServiceLayer,
    aws.BusServiceLayer,
    aws.EcsTaskRunnerServiceLayer,
  )
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const s3 = yield* aws.S3Service
      const bus = yield* aws.BusService
      yield* aws.SQSService
      yield* aws.SMSService
      yield* aws.EcsTaskRunnerService
      yield* bus.sendFinalizedEvent('demo', '0042', 'sess-1', { expectedCount: 8 })
      return yield* s3.getPresignedUrl('submissions', 'demo/ref/01/photo.jpg', 'GET')
    }).pipe(Effect.provide(layer)),
  )
  expect(result).toBe(
    'https://test.public.blob.vercel-storage.com/submissions/demo/ref/01/photo.jpg',
  )
  expect(queueSend).toHaveBeenCalledWith(
    'marathon-finalize',
    { domain: 'demo', reference: '0042', uploadSessionId: 'sess-1' },
    { idempotencyKey: 'finalize:demo:0042:sess-1' },
  )
  expect(queueSend).toHaveBeenCalledWith(
    'marathon-contact-sheet',
    { domain: 'demo', reference: '0042', uploadSessionId: 'sess-1' },
    { idempotencyKey: 'contact-sheet:demo:0042:sess-1' },
  )

  queueSend.mockClear()
  await Effect.runPromise(
    aws.BusService.use((bus) =>
      bus.sendFinalizedEvent('demo', '0099', 'sess-2', { expectedCount: 1 }),
    ).pipe(Effect.provide(aws.BusServiceLayer)),
  )
  expect(queueSend).toHaveBeenCalledTimes(1)
  expect(queueSend).toHaveBeenCalledWith(
    'marathon-finalize',
    { domain: 'demo', reference: '0099', uploadSessionId: 'sess-2' },
    { idempotencyKey: 'finalize:demo:0099:sess-2' },
  )
})
