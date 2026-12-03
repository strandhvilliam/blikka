'use client'

import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'

import {
  isAbortError,
  supportsDirectoryPicker,
  writeManifestToDirectory,
} from '@/lib/export/write-manifest-to-directory'

export type FolderDownloadState =
  | { status: 'idle' }
  | { status: 'preparing'; label: string }
  | {
      status: 'writing'
      label: string
      completed: number
      total: number
      written: number
      skipped: number
      currentPath: string
    }
  | {
      status: 'done'
      label: string
      rootFolder: string
      written: number
      skipped: number
      failed: Array<{ path: string; reason: string }>
    }
  | { status: 'error'; label: string; message: string }

export function useFolderDownload() {
  const [state, setState] = useState<FolderDownloadState>({ status: 'idle' })
  const abortRef = useRef<AbortController | null>(null)

  const start = useCallback(
    async ({
      manifestUrl,
      label,
      pickerId,
    }: {
      manifestUrl: string
      label: string
      pickerId?: string
    }) => {
      if (!supportsDirectoryPicker()) {
        toast.error('This browser cannot save directly to a folder', {
          description:
            'Use Chrome, Edge, or another Chromium browser to download photo archives to a folder.',
        })
        return
      }

      const controller = new AbortController()
      abortRef.current = controller
      setState({ status: 'preparing', label })

      try {
        const result = await writeManifestToDirectory(manifestUrl, {
          pickerId,
          concurrency: 4,
          skipExisting: true,
          signal: controller.signal,
          onProgress: (progress) =>
            setState({
              status: 'writing',
              label,
              completed: progress.completed,
              total: progress.total,
              written: progress.written,
              skipped: progress.skipped,
              currentPath: progress.currentPath,
            }),
        })
        setState({
          status: 'done',
          label,
          rootFolder: result.rootFolder,
          written: result.written,
          skipped: result.skipped,
          failed: result.failed,
        })
      } catch (error) {
        if (isAbortError(error)) {
          setState({ status: 'idle' })
          return
        }
        setState({
          status: 'error',
          label,
          message: error instanceof Error ? error.message : 'Something went wrong.',
        })
      } finally {
        abortRef.current = null
      }
    },
    [],
  )

  const cancel = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const reset = useCallback(() => {
    abortRef.current = null
    setState({ status: 'idle' })
  }, [])

  return { state, start, cancel, reset }
}
