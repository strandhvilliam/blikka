import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { Cause, Config, Effect, Option } from 'effect'
import { appRouter, createCallerFactory, createTRPCContext } from '@blikka/api/trpc'
import {
  ContactSheetBuilder,
  InvalidSheetParamsError,
  ContactSheetBuildError,
} from '@blikka/image-manipulation'
import { S3Service } from '@blikka/aws'
import { serverRuntime, type RuntimeDependencies } from '@/lib/server-runtime'
import { resolveContactSheetsSponsor } from '@/lib/sponsors/contact-sheets-sponsor'
import { sanitizeFilenameSegment } from '@/app/(marathon)/admin/[domain]/dashboard/export/_lib/sanitize-filename-segment'
import {
  parseCustomContactSheetConfigObject,
  parseCustomContactSheetUploadedKeys,
} from './_lib/contracts'

export const runtime = 'nodejs'
export const maxDuration = 180

const createCaller = createCallerFactory(appRouter)

function jsonError(message: string, status: number, details?: string) {
  return NextResponse.json({ error: message, details: details ?? message }, { status })
}

function getDateStamp() {
  return new Date().toISOString().split('T')[0]
}

function customContactSheetPostEffect(
  request: NextRequest,
  domain: string,
): Effect.Effect<NextResponse, never, RuntimeDependencies> {
  return Effect.gen(function* () {
    const rawBody = yield* Effect.tryPromise({
      try: () => request.json() as Promise<unknown>,
      catch: () => new Error('Invalid JSON payload'),
    })

    if (!rawBody || typeof rawBody !== 'object') {
      return jsonError('Invalid payload', 400)
    }

    const bodyRecord = rawBody as Record<string, unknown>
    const parsedConfig = parseCustomContactSheetConfigObject(bodyRecord.config)
    if (!parsedConfig.ok) {
      return jsonError('Invalid config', 400, parsedConfig.message)
    }
    const config = parsedConfig.config

    const parsedKeys = parseCustomContactSheetUploadedKeys(
      bodyRecord.uploadedKeys,
      domain,
      config.photoCount,
    )
    if (!parsedKeys.ok) {
      return jsonError('Invalid images', 400, parsedKeys.message)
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

    const topicByIndex = new Map(config.topics.map((topic) => [topic.orderIndex, topic.name]))
    for (let orderIndex = 0; orderIndex < config.photoCount; orderIndex++) {
      const label = topicByIndex.get(orderIndex)
      if (!label?.trim()) {
        return jsonError('Invalid topics', 400, `Missing label for photo ${orderIndex + 1}`)
      }
    }

    const contactSheetsBucketName = yield* Config.string('CONTACT_SHEETS_BUCKET_NAME')
    const stagingKeys = parsedKeys.uploadedKeys.map((entry) => entry.key)

    const cleanupStaging = Effect.forEach(
      stagingKeys,
      (key) =>
        S3Service.use((s3) => s3.deleteFile(contactSheetsBucketName, key)).pipe(
          Effect.catch(() =>
            Effect.logWarning(`Failed to clean up custom contact sheet staging key: ${key}`),
          ),
        ),
      { concurrency: 4, discard: true },
    )

    return yield* Effect.gen(function* () {
      const downloadedImages = yield* Effect.forEach(
        parsedKeys.uploadedKeys,
        ({ orderIndex, key }) =>
          Effect.gen(function* () {
            const file = yield* S3Service.use((s3) => s3.getFile(contactSheetsBucketName, key))
            if (Option.isNone(file)) {
              return yield* Effect.fail(
                new InvalidSheetParamsError({
                  message: `Uploaded image missing for slot ${orderIndex + 1}`,
                }),
              )
            }
            return { orderIndex, buffer: Buffer.from(file.value) }
          }),
        { concurrency: 2 },
      )

      let sponsorImage: Buffer | undefined

      if (config.includeSponsor) {
        const sponsors = yield* Effect.promise(() => caller.sponsors.getByMarathon({ domain }))
        const sponsor = resolveContactSheetsSponsor(sponsors)

        if (!sponsor) {
          return jsonError(
            'Sponsor missing',
            400,
            'Upload a contact-sheets sponsor first or disable the sponsor slot',
          )
        }

        const sponsorsBucketName = yield* Config.string('SPONSORS_BUCKET_NAME')
        const sponsorFile = yield* S3Service.use((s3) => s3.getFile(sponsorsBucketName, sponsor.key))

        if (Option.isNone(sponsorFile)) {
          return jsonError(
            'Sponsor image not found',
            400,
            `Missing sponsor object: ${sponsor.key}`,
          )
        }

        sponsorImage = Buffer.from(sponsorFile.value)
      }

      const buffer = yield* ContactSheetBuilder.use((builder) =>
        builder.createSheet({
          reference: config.reference,
          images: downloadedImages,
          sponsorImage,
          sponsorPosition: config.sponsorPosition,
          topics: config.topics,
          format: config.format,
        }),
      )

      const referenceSegment = sanitizeFilenameSegment(config.reference) || 'custom'
      const filename = `contact-sheet-${referenceSegment}-${getDateStamp()}.jpg`
      const outputKey = `${domain}/custom-sheets/contact_sheet_${referenceSegment}_${getDateStamp()}_${randomUUID().slice(0, 8)}.jpg`

      // Persist the rendered JPEG in storage and return a direct download URL so large A3/305x425
      // sheets never hit Vercel's 4.5 MB function response body limit.
      yield* S3Service.use((s3) => s3.putFile(contactSheetsBucketName, outputKey, buffer))
      const downloadUrl = yield* S3Service.use((s3) =>
        s3.getPresignedUrl(contactSheetsBucketName, outputKey, 'GET', { expiresIn: 3600 }),
      )

      return NextResponse.json({ downloadUrl, filename })
    }).pipe(Effect.ensuring(cleanupStaging))
  }).pipe(
    Effect.catchCause((cause) => {
      const error = Cause.squash(cause)
      if (error instanceof InvalidSheetParamsError) {
        return Effect.succeed(jsonError('Invalid sheet parameters', 400, error.message))
      }
      if (error instanceof ContactSheetBuildError) {
        return Effect.succeed(jsonError('Failed to build contact sheet', 500, error.message))
      }
      if (error instanceof Error) {
        return Effect.succeed(jsonError('Failed to generate contact sheet', 500, error.message))
      }
      return Effect.succeed(jsonError('Failed to generate contact sheet', 500, 'Unknown error'))
    }),
  )
}

export async function POST(
  request: NextRequest,
  routeContext: { params: Promise<{ domain: string }> },
) {
  const { domain } = await routeContext.params

  try {
    return await serverRuntime.runPromise(customContactSheetPostEffect(request, domain))
  } catch (error) {
    console.error(error)
    return jsonError(
      'Failed to generate contact sheet',
      500,
      error instanceof Error ? error.message : 'Unknown error',
    )
  }
}
