import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import { BlikkaApi } from "./BlikkaApi.ts";
import {
  formatBytes,
  formatDuration,
  InsufficientDiskSpaceError,
  isInsufficientDiskSpaceError,
  resolveSafeTargetPathEffect,
  type UnsafeArchivePathError,
} from "./paths.ts";
import { type CliApiError, type ExportManifestInfo, type ExportManifestItem } from "./schemas.ts";

const MAX_RETRIES = 4;
const DRY_RUN_PREVIEW_LIMIT = 30;
const PART_SUFFIX = ".blikka.part";

export type FailedDownload = {
  readonly path: string;
  readonly reason: string;
};

export type PullProgress = {
  readonly completedFiles: number;
  readonly totalFiles: number;
  readonly downloadedFiles: number;
  readonly skippedFiles: number;
  readonly failedFiles: number;
  readonly completedBytes: number;
  readonly totalBytes: number;
  readonly elapsedMs: number;
};

export type PullReporter = {
  readonly onInfo?: (info: ExportManifestInfo, outDir: string) => void;
  readonly onDryRunPaths?: (paths: ReadonlyArray<string>, totalFiles: number) => void;
  readonly onProgress?: (progress: PullProgress) => void;
  readonly onFileFailed?: (failure: FailedDownload) => void;
  readonly onComplete?: (result: PullResult) => void;
};

export type PullOptions = {
  readonly apiUrl: string;
  readonly token: string;
  readonly outDir?: string | undefined;
  readonly concurrency: number;
  readonly dryRun: boolean;
  readonly skipSpaceCheck?: boolean | undefined;
  readonly retryBaseDelay?: Duration.Input | undefined;
  readonly reporter?: PullReporter | undefined;
};

export type PullResult = {
  readonly info: ExportManifestInfo;
  readonly outDir: string;
  readonly dryRun: boolean;
  readonly downloadedFiles: number;
  readonly skippedFiles: number;
  readonly downloadedBytes: number;
  readonly skippedBytes: number;
  readonly failed: ReadonlyArray<FailedDownload>;
  readonly elapsedMs: number;
};

class DownloadAttemptError extends Schema.TaggedError<DownloadAttemptError>()("DownloadAttemptError", {
  reason: Schema.String,
  retryable: Schema.Boolean,
}) {}

const isRetryableStatus = (status: number): boolean => status === 429 || (status >= 500 && status <= 599);

const findExistingAncestor = async (targetPath: string): Promise<string> => {
  let current = path.resolve(targetPath);

  while (true) {
    try {
      await fs.access(current);

      return current;
    } catch {
      const parent = path.dirname(current);

      if (parent === current) {
        return current;
      }

      current = parent;
    }
  }
};

const directoryExists = async (dirPath: string): Promise<boolean> => {
  try {
    const stat = await fs.stat(dirPath);

    return stat.isDirectory();
  } catch {
    return false;
  }
};

const checkFreeDiskSpace = (outDir: string, requiredBytes: number): Effect.Effect<void, InsufficientDiskSpaceError> =>
  Effect.tryPromise({
    try: async () => {
      if (requiredBytes <= 0 || (await directoryExists(outDir))) {
        return;
      }

      const ancestor = await findExistingAncestor(outDir);

      try {
        const stats = await fs.statfs(ancestor);
        const availableBytes = stats.bavail * stats.bsize;

        if (Number.isFinite(availableBytes) && availableBytes < requiredBytes) {
          throw new InsufficientDiskSpaceError({ requiredBytes, availableBytes, targetDir: outDir });
        }
      } catch (error) {
        if (isInsufficientDiskSpaceError(error)) {
          throw error;
        }
      }
    },
    catch: (error) =>
      isInsufficientDiskSpaceError(error)
        ? error
        : new InsufficientDiskSpaceError({ requiredBytes, availableBytes: 0, targetDir: outDir }),
  });

const fileAlreadyComplete = (targetPath: string, expectedBytes: number): Effect.Effect<boolean> =>
  Effect.tryPromise({
    try: async () => {
      const stats = await fs.stat(targetPath);

      return stats.isFile() && stats.size === expectedBytes;
    },
    catch: () => false,
  }).pipe(Effect.orElseSucceed(() => false));

const removeIfExists = (filePath: string): Effect.Effect<void> =>
  Effect.tryPromise({
    try: () => fs.unlink(filePath),
    catch: () => undefined,
  }).pipe(Effect.ignore);

const ensureDir = (dirPath: string): Effect.Effect<void, DownloadAttemptError> =>
  Effect.tryPromise({
    try: () => fs.mkdir(dirPath, { recursive: true }),
    catch: (error) =>
      new DownloadAttemptError({
        reason: Predicate.isError(error) ? error.message : String(error),
        retryable: false,
      }),
  }).pipe(Effect.asVoid);

const streamResponseToPartFile = async (response: Response, partPath: string): Promise<number> => {
  if (response.body === null) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    await fs.writeFile(partPath, bytes);

    return bytes.byteLength;
  }

  const handle = await fs.open(partPath, "w");
  const reader = response.body.getReader();
  let written = 0;

  try {
    while (true) {
      const chunk = await reader.read();

      if (chunk.done) {
        break;
      }

      if (chunk.value.byteLength > 0) {
        await handle.write(chunk.value);
        written += chunk.value.byteLength;
      }
    }
  } finally {
    reader.releaseLock();
    await handle.close();
  }

  return written;
};

const downloadSingleItem = Effect.fn("BlikkaCli.downloadSingleItem")(function* (params: {
  readonly item: ExportManifestItem;
  readonly targetPath: string;
  readonly retryBaseDelay: Duration.Input;
  readonly refreshUrl: Effect.Effect<string | null, CliApiError>;
}) {
  const api = yield* BlikkaApi;
  const partPath = `${params.targetPath}${PART_SUFFIX}`;

  yield* ensureDir(path.dirname(params.targetPath));

  const state = { url: params.item.url, refreshed: false };

  const attempt = Effect.gen(function* () {
    const response = yield* api
      .fetchObject(state.url)
      .pipe(Effect.mapError((error) => new DownloadAttemptError({ reason: error.reason, retryable: true })));

    if (response.status === 403 && !state.refreshed) {
      state.refreshed = true;

      const freshUrl = yield* params.refreshUrl.pipe(
        Effect.mapError((error) => new DownloadAttemptError({ reason: error.reason, retryable: false })),
      );

      if (freshUrl !== null) {
        state.url = freshUrl;

        return yield* new DownloadAttemptError({ reason: "Presigned URL expired; refreshed", retryable: true });
      }
    }

    if (!response.ok) {
      return yield* new DownloadAttemptError({
        reason: `HTTP ${response.status}`,
        retryable: isRetryableStatus(response.status),
      });
    }

    const bytesWritten = yield* Effect.tryPromise({
      try: () => streamResponseToPartFile(response, partPath),
      catch: (error) =>
        new DownloadAttemptError({
          reason: Predicate.isError(error) ? error.message : String(error),
          retryable: true,
        }),
    });

    if (bytesWritten !== params.item.byte_size) {
      yield* removeIfExists(partPath);

      return yield* new DownloadAttemptError({
        reason: `Size mismatch: expected ${params.item.byte_size} bytes, got ${bytesWritten}`,
        retryable: true,
      });
    }

    yield* Effect.tryPromise({
      try: () => fs.rename(partPath, params.targetPath),
      catch: (error) =>
        new DownloadAttemptError({
          reason: Predicate.isError(error) ? error.message : String(error),
          retryable: false,
        }),
    });
  }).pipe(Effect.tapError(() => removeIfExists(partPath)));

  const retrySchedule = Schedule.max([Schedule.exponential(params.retryBaseDelay), Schedule.recurs(MAX_RETRIES)]);

  yield* attempt.pipe(
    Effect.retry({
      schedule: retrySchedule,
      while: (error) => error.retryable,
    }),
  );
});

export const pullExport = Effect.fn("BlikkaCli.pullExport")(function* (
  options: PullOptions,
): Effect.fn.Return<PullResult, CliApiError | InsufficientDiskSpaceError | UnsafeArchivePathError, BlikkaApi> {
  const api = yield* BlikkaApi;
  const startedAt = Date.now();
  const retryBaseDelay = options.retryBaseDelay ?? Duration.millis(250);
  const apiUrl = options.apiUrl.replace(/\/+$/, "");

  const info = yield* api.currentExport(apiUrl, options.token);
  const outDir = path.resolve(options.outDir ?? `./${info.competition_slug}`);

  options.reporter?.onInfo?.(info, outDir);

  const pageIndices = Array.from({ length: info.page_count }, (_, index) => index);

  if (options.dryRun) {
    const previewPaths: Array<string> = [];

    yield* Effect.forEach(
      pageIndices,
      (pageIndex) =>
        Effect.gen(function* () {
          const page = yield* api.exportPage(apiUrl, options.token, pageIndex);

          yield* Effect.forEach(
            page.items,
            (item) =>
              resolveSafeTargetPathEffect(outDir, item.path).pipe(
                Effect.tap(() =>
                  Effect.sync(() => {
                    if (previewPaths.length < DRY_RUN_PREVIEW_LIMIT) {
                      previewPaths.push(item.path);
                    }
                  }),
                ),
              ),
            { concurrency: 1, discard: true },
          );
        }),
      { concurrency: 1, discard: true },
    );

    options.reporter?.onDryRunPaths?.(previewPaths, info.total_files);

    const dryResult: PullResult = {
      info,
      outDir,
      dryRun: true,
      downloadedFiles: 0,
      skippedFiles: 0,
      downloadedBytes: 0,
      skippedBytes: 0,
      failed: [],
      elapsedMs: Date.now() - startedAt,
    };

    options.reporter?.onComplete?.(dryResult);

    return dryResult;
  }

  if (!options.skipSpaceCheck) {
    yield* checkFreeDiskSpace(outDir, info.total_bytes);
  }

  yield* Effect.tryPromise({
    try: () => fs.mkdir(outDir, { recursive: true }),
    catch: (error) =>
      new InsufficientDiskSpaceError({
        requiredBytes: info.total_bytes,
        availableBytes: 0,
        targetDir: `${outDir} (${Predicate.isError(error) ? error.message : String(error)})`,
      }),
  });

  const counters = {
    downloadedFiles: 0,
    skippedFiles: 0,
    downloadedBytes: 0,
    skippedBytes: 0,
  };

  const failed: Array<FailedDownload> = [];

  const emitProgress = () => {
    options.reporter?.onProgress?.({
      completedFiles: counters.downloadedFiles + counters.skippedFiles + failed.length,
      totalFiles: info.total_files,
      downloadedFiles: counters.downloadedFiles,
      skippedFiles: counters.skippedFiles,
      failedFiles: failed.length,
      completedBytes: counters.downloadedBytes + counters.skippedBytes,
      totalBytes: info.total_bytes,
      elapsedMs: Date.now() - startedAt,
    });
  };

  yield* Effect.forEach(
    pageIndices,
    (pageIndex) =>
      Effect.gen(function* () {
        const page = yield* api.exportPage(apiUrl, options.token, pageIndex);

        const refreshedPageMap = yield* Effect.cached(
          api
            .exportPage(apiUrl, options.token, pageIndex)
            .pipe(Effect.map((freshPage) => new Map(freshPage.items.map((entry) => [entry.path, entry.url])))),
        );

        yield* Effect.forEach(
          page.items,
          (item) =>
            Effect.gen(function* () {
              const targetPath = yield* resolveSafeTargetPathEffect(outDir, item.path);

              if (yield* fileAlreadyComplete(targetPath, item.byte_size)) {
                counters.skippedFiles += 1;
                counters.skippedBytes += item.byte_size;
                emitProgress();

                return;
              }

              yield* downloadSingleItem({
                item,
                targetPath,
                retryBaseDelay,
                refreshUrl: refreshedPageMap.pipe(Effect.map((urlMap) => urlMap.get(item.path) ?? null)),
              });

              counters.downloadedFiles += 1;
              counters.downloadedBytes += item.byte_size;
              emitProgress();
            }).pipe(
              Effect.catch((error) =>
                Effect.sync(() => {
                  const failure: FailedDownload = { path: item.path, reason: error.reason };

                  failed.push(failure);
                  options.reporter?.onFileFailed?.(failure);
                  emitProgress();
                }),
              ),
            ),
          { concurrency: options.concurrency, discard: true },
        );
      }),
    { concurrency: 1, discard: true },
  );

  const result: PullResult = {
    info,
    outDir,
    dryRun: false,
    downloadedFiles: counters.downloadedFiles,
    skippedFiles: counters.skippedFiles,
    downloadedBytes: counters.downloadedBytes,
    skippedBytes: counters.skippedBytes,
    failed,
    elapsedMs: Date.now() - startedAt,
  };

  options.reporter?.onComplete?.(result);

  return result;
});

export const createConsoleReporter = (stdout: NodeJS.WriteStream, stderr: NodeJS.WriteStream): PullReporter => {
  const isTty = Boolean(stdout.isTTY);
  let lastLineLength = 0;
  let lastNonTtyLogged = 0;

  const clearTtyLine = () => {
    if (isTty && lastLineLength > 0) {
      stdout.write(`\r${" ".repeat(lastLineLength)}\r`);
      lastLineLength = 0;
    }
  };

  return {
    onInfo: (info, outDir) => {
      const anonymized = info.anonymize ? ", anonymized" : "";
      stdout.write(
        `${info.competition_name} (${info.scope}, ${info.layout}${anonymized})\n${info.total_files.toLocaleString()} files, ${formatBytes(info.total_bytes)} -> ${outDir}\n`,
      );
    },
    onDryRunPaths: (paths, totalFiles) => {
      for (const entry of paths) {
        stdout.write(`  ${entry}\n`);
      }

      if (totalFiles > paths.length) {
        stdout.write(`  ... and ${(totalFiles - paths.length).toLocaleString()} more files\n`);
      }
    },
    onProgress: (progress) => {
      const pct = progress.totalFiles > 0 ? Math.round((progress.completedFiles / progress.totalFiles) * 100) : 100;
      const elapsedSeconds = Math.max(progress.elapsedMs / 1000, 0.001);
      const bytesPerSecond = progress.completedBytes / elapsedSeconds;
      const line = `${pct}% (${progress.completedFiles}/${progress.totalFiles}) ${formatBytes(progress.completedBytes)} / ${formatBytes(progress.totalBytes)} · ${formatBytes(bytesPerSecond)}/s`;

      if (isTty) {
        const padded = line.length < lastLineLength ? line.padEnd(lastLineLength, " ") : line;
        stdout.write(`\r${padded}`);
        lastLineLength = line.length;
      } else if (
        progress.completedFiles === progress.totalFiles ||
        progress.completedFiles - lastNonTtyLogged >= 50 ||
        progress.completedFiles === 1
      ) {
        lastNonTtyLogged = progress.completedFiles;
        stdout.write(`${line}\n`);
      }
    },
    onFileFailed: (failure) => {
      clearTtyLine();
      stderr.write(`Failed: ${failure.path} (${failure.reason})\n`);
    },
    onComplete: (result) => {
      clearTtyLine();

      if (result.dryRun) {
        stdout.write(
          `Dry run complete: ${result.info.total_files.toLocaleString()} files (${formatBytes(result.info.total_bytes)}) verified.\n`,
        );

        return;
      }

      const elapsedSeconds = Math.max(result.elapsedMs / 1000, 0.001);
      const speed = result.downloadedBytes > 0 ? ` (${formatBytes(result.downloadedBytes / elapsedSeconds)}/s)` : "";
      stdout.write(
        `Done in ${formatDuration(result.elapsedMs)}: ${result.downloadedFiles.toLocaleString()} downloaded (${formatBytes(result.downloadedBytes)})${speed}, ${result.skippedFiles.toLocaleString()} skipped, ${result.failed.length.toLocaleString()} failed.\n`,
      );

      if (result.failed.length > 0) {
        stderr.write("Re-run the same command to retry only the missing files.\n");
      }
    },
  };
};
