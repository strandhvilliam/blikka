import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";

const RETRY_COUNT = 2;
const RETRY_SCHEDULE = Schedule.exponential("600 millis", 3);

export class UploadTransferError extends Schema.TaggedError<UploadTransferError>()("UploadTransferError", {
  retryable: Schema.Boolean,
}) {}

export type PutPresignedOptions = {
  readonly url: string;
  readonly file: File;
  readonly contentType: string;
  readonly onProgress: (percent: number) => void;
};

const isRetryableStatus = (status: number) => status === 408 || status === 429 || status >= 500;

const attemptPut = (opts: PutPresignedOptions): Effect.Effect<void, UploadTransferError> =>
  Effect.callback<void, UploadTransferError>((resume) => {
    const xhr = new XMLHttpRequest();

    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && event.total > 0) {
        const percent = Math.min(99, Math.round((event.loaded / event.total) * 100));

        opts.onProgress(percent);
      }
    });

    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        opts.onProgress(100);
        resume(Effect.void);

        return;
      }

      resume(Effect.fail(new UploadTransferError({ retryable: isRetryableStatus(xhr.status) })));
    });

    xhr.addEventListener("error", () => {
      resume(Effect.fail(new UploadTransferError({ retryable: true })));
    });

    xhr.addEventListener("timeout", () => {
      resume(Effect.fail(new UploadTransferError({ retryable: true })));
    });

    xhr.open("PUT", opts.url);
    xhr.setRequestHeader("Content-Type", opts.contentType);
    xhr.send(opts.file);

    return Effect.sync(() => {
      xhr.abort();
    });
  });

export const putPresignedFile = Effect.fn("uploadTransfer.putPresignedFile")(function* (opts: PutPresignedOptions) {
  return yield* attemptPut(opts).pipe(
    Effect.tapError((error) => (error.retryable ? Effect.sync(() => opts.onProgress(0)) : Effect.void)),
    Effect.retry({
      schedule: RETRY_SCHEDULE,
      times: RETRY_COUNT,
      while: (error) => error.retryable,
    }),
  );
});
