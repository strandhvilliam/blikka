'use client'

/**
 * Writes a photo archive manifest directly into a folder chosen by the organizer using the
 * File System Access API (`showDirectoryPicker`).
 *
 * Key properties for medium-sized marathons on Vercel:
 * - Fetches directly from storage CDN URLs (`url`) first so large originals bypass Vercel
 *   Function invocations and the 4.5 MB response limit, falling back to `fallbackUrl` if needed.
 * - Streams response bodies straight into disk handles without buffering huge JPEGs in RAM.
 * - Uses bounded concurrency (default 4) and skips already-written non-empty files so an
 *   interrupted download can be resumed by picking the same folder again.
 */

export interface FolderArchiveManifestFile {
  path: string
  url: string
  fallbackUrl?: string
}

export interface FolderArchiveManifest {
  rootFolder: string
  files: FolderArchiveManifestFile[]
  textFiles: Array<{ path: string; content: string }>
}

export interface FolderWriteProgress {
  completed: number
  total: number
  written: number
  skipped: number
  failedCount: number
  currentPath: string
}

export interface FolderWriteResult {
  rootFolder: string
  written: number
  skipped: number
  failed: Array<{ path: string; reason: string }>
}

interface WritableFileStreamLike {
  write(data: Blob | string): Promise<void>
  close(): Promise<void>
  abort?(): Promise<void>
}
interface FileHandleLike {
  getFile(): Promise<{ size: number }>
  createWritable(): Promise<WritableFileStreamLike>
}
interface DirectoryHandleLike {
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryHandleLike>
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike>
}
interface DirectoryPickerWindow {
  showDirectoryPicker(options?: {
    mode?: 'read' | 'readwrite'
    id?: string
  }): Promise<DirectoryHandleLike>
}

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

export async function writeManifestToDirectory(
  manifestUrl: string,
  options: {
    pickerId?: string
    concurrency?: number
    skipExisting?: boolean
    onProgress?: (progress: FolderWriteProgress) => void
    signal?: AbortSignal
  } = {},
): Promise<FolderWriteResult> {
  const {
    pickerId = 'blikka-photo-archive',
    concurrency = 4,
    skipExisting = true,
    onProgress,
    signal,
  } = options

  // Ask for the folder first so cancelling the picker aborts before fetching the manifest.
  const rootHandle = await (window as unknown as DirectoryPickerWindow).showDirectoryPicker({
    mode: 'readwrite',
    id: pickerId,
  })

  const response = await fetch(manifestUrl, { signal })
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response))
  }
  const manifest = (await response.json()) as FolderArchiveManifest

  const total = manifest.textFiles.length + manifest.files.length
  const failed: FolderWriteResult['failed'] = []
  const directoryCache = new Map<string, Promise<DirectoryHandleLike>>()
  let completed = 0
  let written = 0
  let skipped = 0

  const emit = (currentPath: string) =>
    onProgress?.({
      completed,
      total,
      written,
      skipped,
      failedCount: failed.length,
      currentPath,
    })

  // Write README/metadata text files first.
  for (const textFile of manifest.textFiles) {
    throwIfAborted(signal)
    emit(textFile.path)
    try {
      const { directory, fileName } = await resolveDirectory(rootHandle, textFile.path, directoryCache)
      const handle = await directory.getFileHandle(fileName, { create: true })
      await writeTextToHandle(handle, textFile.content)
      written += 1
    } catch (error) {
      if (isAbortError(error)) throw error
      failed.push({ path: textFile.path, reason: describeError(error) })
    }
    completed += 1
    emit(textFile.path)
  }

  let cursor = 0
  const workerCount = Math.min(Math.max(1, concurrency), Math.max(1, manifest.files.length))

  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      throwIfAborted(signal)
      const index = cursor++
      const file = manifest.files[index]
      if (!file) return

      emit(file.path)
      try {
        const { directory, fileName } = await resolveDirectory(rootHandle, file.path, directoryCache)

        if (skipExisting && (await fileAlreadyExistsNonEmpty(directory, fileName))) {
          skipped += 1
        } else {
          const imageResponse = await fetchWithFallback(file.url, file.fallbackUrl, signal)
          const handle = await directory.getFileHandle(fileName, { create: true })
          await streamResponseToHandle(imageResponse, handle, signal)
          written += 1
        }
      } catch (error) {
        if (isAbortError(error)) throw error
        failed.push({ path: file.path, reason: describeError(error) })
      }
      completed += 1
      emit(file.path)
    }
  })

  await Promise.all(workers)

  return {
    rootFolder: manifest.rootFolder,
    written,
    skipped,
    failed,
  }
}

async function fetchWithFallback(
  url: string,
  fallbackUrl: string | undefined,
  signal: AbortSignal | undefined,
): Promise<Response> {
  try {
    const response = await fetch(url, { mode: 'cors', signal })
    if (response.ok) return response
    if (!fallbackUrl) {
      throw new Error(`HTTP ${response.status}`)
    }
  } catch (error) {
    if (isAbortError(error) || !fallbackUrl) throw error
  }

  const fallbackResponse = await fetch(fallbackUrl, { signal })
  if (!fallbackResponse.ok) {
    throw new Error(`HTTP ${fallbackResponse.status}`)
  }
  return fallbackResponse
}

async function fileAlreadyExistsNonEmpty(
  directory: DirectoryHandleLike,
  fileName: string,
): Promise<boolean> {
  try {
    const existingHandle = await directory.getFileHandle(fileName, { create: false })
    const existingFile = await existingHandle.getFile()
    return existingFile.size > 0
  } catch {
    return false
  }
}

async function resolveDirectory(
  root: DirectoryHandleLike,
  path: string,
  cache: Map<string, Promise<DirectoryHandleLike>>,
): Promise<{ directory: DirectoryHandleLike; fileName: string }> {
  const segments = path.split('/').filter(Boolean)
  const fileName = segments.pop()
  if (!fileName) {
    throw new Error(`Invalid path: ${path}`)
  }

  let directory = root
  let accumulated = ''
  for (const segment of segments) {
    accumulated = accumulated ? `${accumulated}/${segment}` : segment
    let pending = cache.get(accumulated)
    if (!pending) {
      const parent = directory
      pending = parent.getDirectoryHandle(segment, { create: true })
      cache.set(accumulated, pending)
    }
    directory = await pending
  }

  return { directory, fileName }
}

async function writeTextToHandle(handle: FileHandleLike, content: string): Promise<void> {
  const writable = await handle.createWritable()
  try {
    await writable.write(content)
    await writable.close()
  } catch (error) {
    await writable.abort?.().catch(() => {})
    throw error
  }
}

async function streamResponseToHandle(
  response: Response,
  handle: FileHandleLike,
  signal: AbortSignal | undefined,
): Promise<void> {
  const writable = await handle.createWritable()
  if (response.body && typeof response.body.pipeTo === 'function') {
    try {
      await response.body.pipeTo(writable as unknown as WritableStream<Uint8Array>, { signal })
      return
    } catch (error) {
      await writable.abort?.().catch(() => {})
      throw error
    }
  }

  try {
    const blob = await response.blob()
    await writable.write(blob)
    await writable.close()
  } catch (error) {
    await writable.abort?.().catch(() => {})
    throw error
  }
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError')
  }
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error'
}

async function extractErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string; details?: string }
    return body.details ?? body.error ?? `Request failed (${response.status})`
  } catch {
    return `Request failed (${response.status})`
  }
}
