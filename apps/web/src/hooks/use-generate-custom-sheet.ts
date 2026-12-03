'use client'

import { useTransition } from 'react'
import { toast } from 'sonner'
import type { SponsorPosition } from '@blikka/image-manipulation'
import type { ContactSheetFormatKey, ContactSheetPhotoCount } from '@/lib/contact-sheet/constants'
import type { ContactSheetSlot } from '@/lib/contact-sheet/sheet-slots'
import { uploadFileToPresignedUrlWithRetry } from '@/lib/upload-client'
import { downloadRemoteUrl } from '@/app/(marathon)/admin/[domain]/dashboard/submissions/[participantRef]/[submissionId]/_lib/download-remote-url'

export interface CustomContactSheetConfig {
  reference: string
  format: ContactSheetFormatKey
  sponsorPosition: SponsorPosition
  includeSponsor: boolean
  photoCount: ContactSheetPhotoCount
  topics: Array<{ name: string; orderIndex: number }>
}

interface GenerateCustomSheetInput {
  domain: string
  slots: ContactSheetSlot[]
  config: CustomContactSheetConfig
}

interface PrepareUploadResponse {
  batchId: string
  uploads: Array<{
    orderIndex: number
    key: string
    url: string
    contentType: string
  }>
}

interface BuildSheetResponse {
  downloadUrl: string
  filename: string
}

const UPLOAD_CONCURRENCY = 4

async function extractErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const errorBody = (await response.json()) as { error?: string; details?: string }
    return errorBody.details ?? errorBody.error ?? fallback
  } catch {
    return fallback
  }
}

async function runWithConcurrency<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      const item = items[index]
      if (item !== undefined) {
        await worker(item)
      }
    }
  })
  await Promise.all(runners)
}

export function useGenerateCustomSheet() {
  const [isPending, startTransition] = useTransition()

  const generate = (input: GenerateCustomSheetInput) => {
    startTransition(async () => {
      const { domain, slots, config } = input

      const filesBySlot = slots
        .map((slot, orderIndex) => (slot.file ? { orderIndex, file: slot.file } : null))
        .filter((entry): entry is { orderIndex: number; file: File } => entry !== null)

      try {
        const prepareResponse = await fetch(`/api/admin/${domain}/contact-sheet/custom/prepare`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            files: filesBySlot.map(({ orderIndex, file }) => ({
              orderIndex,
              contentType: file.type || 'image/jpeg',
              size: file.size,
            })),
          }),
        })

        if (!prepareResponse.ok) {
          toast.error(
            await extractErrorMessage(prepareResponse, 'Failed to prepare contact sheet upload'),
          )
          return
        }

        const prepared = (await prepareResponse.json()) as PrepareUploadResponse
        const fileMap = new Map(filesBySlot.map(({ orderIndex, file }) => [orderIndex, file]))

        await runWithConcurrency(prepared.uploads, UPLOAD_CONCURRENCY, async (target) => {
          const file = fileMap.get(target.orderIndex)
          if (!file) {
            throw new Error(`Missing image for slot ${target.orderIndex + 1}`)
          }
          const result = await uploadFileToPresignedUrlWithRetry({
            file,
            presignedUrl: target.url,
            contentType: target.contentType,
          })
          if (!result.ok) {
            throw new Error(
              `Failed to upload image for slot ${target.orderIndex + 1}: ${result.error.message}`,
            )
          }
        })

        const buildResponse = await fetch(`/api/admin/${domain}/contact-sheet/custom`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            config,
            uploadedKeys: prepared.uploads.map(({ orderIndex, key }) => ({ orderIndex, key })),
          }),
        })

        if (!buildResponse.ok) {
          toast.error(await extractErrorMessage(buildResponse, 'Failed to generate contact sheet'))
          return
        }

        const built = (await buildResponse.json()) as BuildSheetResponse
        await downloadRemoteUrl(built.downloadUrl, built.filename)
        toast.success('Contact sheet downloaded')
      } catch (error: unknown) {
        toast.error(
          error instanceof Error
            ? `Failed to generate contact sheet: ${error.message}`
            : 'Failed to generate contact sheet: Unknown error',
        )
      }
    })
  }

  return { generate, isPending }
}
