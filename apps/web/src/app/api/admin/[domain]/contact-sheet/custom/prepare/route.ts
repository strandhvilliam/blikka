import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { Cause, Config, Effect, Schema } from 'effect'
import { appRouter, createCallerFactory, createTRPCContext } from '@blikka/api/trpc'
import { S3Service, resolveSubmissionContentType, resolveSubmissionExtension } from '@blikka/aws'
import {
  ABUSE_MAX_OBJECT_BYTES,
  MAX_NON_JPEG_IMAGE_FILE_BYTES,
} from '@blikka/image-manipulation/constants'
import { serverRuntime, type RuntimeDependencies } from '@/lib/server-runtime'

export const runtime = 'nodejs'

const createCaller = createCallerFactory(appRouter)

const PrepareFileSchema = Schema.Struct({
  orderIndex: Schema.Int,
  contentType: Schema.String,
  size: Schema.Number,
})

const PrepareRequestSchema = Schema.Struct({
  files: Schema.Array(PrepareFileSchema),
})

const ALLOWED_CUSTOM_SHEET_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
])

function jsonError(message: string, status: number, details?: string) {
  return NextResponse.json({ error: message, details: details ?? message }, { status })
}

function prepareCustomContactSheetEffect(
  request: NextRequest,
  domain: string,
): Effect.Effect<NextResponse, never, RuntimeDependencies> {
  return Effect.gen(function* () {
    const rawBody = yield* Effect.tryPromise({
      try: () => request.json(),
      catch: () => new Error('Invalid JSON payload'),
    })

    const parsed = yield* Schema.decodeUnknownEffect(PrepareRequestSchema)(rawBody).pipe(
      Effect.mapError(() => new Error('Invalid prepare request payload')),
    )

    if (parsed.files.length !== 8 && parsed.files.length !== 24) {
      return jsonError('Invalid photo count', 400, 'Expected 8 or 24 images')
    }

    const headers = new Headers(request.headers)
    headers.set('x-marathon-domain', domain)

    const ctx = yield* Effect.promise(() =>
      createTRPCContext({
        runtime: serverRuntime,
        headers,
      }),
    )

    const caller = createCaller(ctx)

    const marathon = yield* Effect.promise(() => caller.marathons.getByDomain({ domain }))
    if (!marathon) {
      return jsonError('Marathon not found', 404)
    }

    if (marathon.mode !== 'marathon') {
      return jsonError('Contact sheet builder is only available for marathon mode', 400)
    }

    const seenIndexes = new Set<number>()
    const validatedFiles: Array<{
      orderIndex: number
      contentType: string
      extension: string
      maxBytes: number
    }> = []

    for (const file of parsed.files) {
      if (file.orderIndex < 0 || file.orderIndex >= parsed.files.length) {
        return jsonError('Invalid order index', 400, `Invalid slot ${file.orderIndex + 1}`)
      }
      if (seenIndexes.has(file.orderIndex)) {
        return jsonError('Duplicate slot', 400, `Duplicate image for slot ${file.orderIndex + 1}`)
      }
      seenIndexes.add(file.orderIndex)

      const mimeType = file.contentType.trim().toLowerCase()
      if (!ALLOWED_CUSTOM_SHEET_MIME_TYPES.has(mimeType)) {
        return jsonError(
          'Unsupported image type',
          400,
          `Slot ${file.orderIndex + 1} must be a JPEG, PNG, or WebP image`,
        )
      }

      const normalizedType = resolveSubmissionContentType(
        mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
      )
      const maxBytes =
        normalizedType === 'image/jpeg' ? ABUSE_MAX_OBJECT_BYTES : MAX_NON_JPEG_IMAGE_FILE_BYTES
      if (file.size <= 0 || file.size > maxBytes) {
        return jsonError(
          'Image too large',
          400,
          `Image for slot ${file.orderIndex + 1} exceeds ${Math.round(maxBytes / (1024 * 1024))} MB`,
        )
      }

      validatedFiles.push({
        orderIndex: file.orderIndex,
        contentType: normalizedType,
        extension: resolveSubmissionExtension(normalizedType),
        maxBytes,
      })
    }

    const contactSheetsBucketName = yield* Config.string('CONTACT_SHEETS_BUCKET_NAME')
    const batchId = randomUUID()

    // Stage into the contact-sheets bucket (not submissions) so Blob completion callbacks never
    // trigger submission processing for manual contact-sheet inputs.
    const uploads = yield* Effect.forEach(
      validatedFiles,
      (file) =>
        Effect.gen(function* () {
          const paddedSlot = String(file.orderIndex + 1).padStart(2, '0')
          const key = `${domain}/custom-staging/${batchId}/${paddedSlot}.${file.extension}`
          const url = yield* S3Service.use((s3) =>
            s3.getPresignedUrl(contactSheetsBucketName, key, 'PUT', {
              contentType: file.contentType,
              expiresIn: 3600,
              maxSizeBytes: file.maxBytes,
            }),
          )
          return {
            orderIndex: file.orderIndex,
            key,
            url,
            contentType: file.contentType,
          }
        }),
      { concurrency: 'unbounded' },
    )

    return NextResponse.json({ batchId, uploads })
  }).pipe(
    Effect.catchCause((cause) => {
      const error = Cause.squash(cause)
      const message = error instanceof Error ? error.message : 'Failed to prepare upload'
      const status =
        message.includes('UNAUTHORIZED') || message.includes('Unauthorized')
          ? 401
          : message.includes('FORBIDDEN') || message.includes('Forbidden')
            ? 403
            : 400
      return Effect.succeed(jsonError('Failed to prepare contact sheet upload', status, message))
    }),
  )
}

export async function POST(
  request: NextRequest,
  routeContext: { params: Promise<{ domain: string }> },
) {
  const { domain } = await routeContext.params

  try {
    return await serverRuntime.runPromise(prepareCustomContactSheetEffect(request, domain))
  } catch (error) {
    console.error(error)
    return jsonError(
      'Failed to prepare contact sheet upload',
      500,
      error instanceof Error ? error.message : 'Unknown error',
    )
  }
}
