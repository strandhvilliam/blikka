import * as path from "node:path";
import * as CliError from "effect/cli/CliError";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

const WINDOWS_DRIVE_PREFIX = /^[a-zA-Z]:/;

export class UnsafeArchivePathError extends Schema.TaggedError<UnsafeArchivePathError>()("UnsafeArchivePathError", {
  archivePath: Schema.String,
  reason: Schema.String,
}) {
  override get message() {
    return `Refusing unsafe archive path "${this.archivePath}": ${this.reason}`;
  }

  override get [CliError.userMessage]() {
    return this.message;
  }
}

export class InsufficientDiskSpaceError extends Schema.TaggedError<InsufficientDiskSpaceError>()(
  "InsufficientDiskSpaceError",
  {
    requiredBytes: Schema.Int,
    availableBytes: Schema.Int,
    targetDir: Schema.String,
  },
) {
  override get message() {
    return `Not enough free disk space in ${this.targetDir}: export needs ${formatBytes(this.requiredBytes)}, only ${formatBytes(this.availableBytes)} available. Pass --skip-space-check to override.`;
  }

  override get [CliError.userMessage]() {
    return this.message;
  }
}

export const isUnsafeArchivePathError = Schema.is(UnsafeArchivePathError);
export const isInsufficientDiskSpaceError = Schema.is(InsufficientDiskSpaceError);

export const resolveSafeTargetPath = (outDir: string, archivePath: string): string => {
  if (archivePath.length === 0) {
    throw new UnsafeArchivePathError({ archivePath, reason: "path is empty" });
  }

  if (archivePath.includes("\0")) {
    throw new UnsafeArchivePathError({ archivePath, reason: "path contains NUL byte" });
  }

  if (archivePath.includes("\\")) {
    throw new UnsafeArchivePathError({ archivePath, reason: "path contains backslash" });
  }

  if (archivePath.startsWith("/")) {
    throw new UnsafeArchivePathError({ archivePath, reason: "path is absolute" });
  }

  if (WINDOWS_DRIVE_PREFIX.test(archivePath)) {
    throw new UnsafeArchivePathError({ archivePath, reason: "path has Windows drive prefix" });
  }

  const segments = archivePath.split("/");

  for (const segment of segments) {
    if (segment.length === 0 || segment === "." || segment === "..") {
      throw new UnsafeArchivePathError({ archivePath, reason: `invalid segment "${segment}"` });
    }
  }

  const resolvedRoot = path.resolve(outDir);
  const resolvedTarget = path.resolve(resolvedRoot, ...segments);
  const prefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : `${resolvedRoot}${path.sep}`;

  if (!resolvedTarget.startsWith(prefix)) {
    throw new UnsafeArchivePathError({ archivePath, reason: "path escapes output directory" });
  }

  return resolvedTarget;
};

export const resolveSafeTargetPathEffect = (
  outDir: string,
  archivePath: string,
): Effect.Effect<string, UnsafeArchivePathError> =>
  Effect.try({
    try: () => resolveSafeTargetPath(outDir, archivePath),
    catch: (error) =>
      isUnsafeArchivePathError(error) ? error : new UnsafeArchivePathError({ archivePath, reason: String(error) }),
  });

export const normalizeApiUrl = (raw: string): string | null => {
  try {
    const parsed = new URL(raw);

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }

    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
};

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

export const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }

  let value = bytes;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const unit = BYTE_UNITS[unitIndex] ?? "B";

  return unitIndex === 0 ? `${Math.round(value)} ${unit}` : `${value.toFixed(1)} ${unit}`;
};

export const formatDuration = (ms: number): string => {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  }

  if (minutes > 0) {
    return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  }

  return `${seconds}s`;
};
