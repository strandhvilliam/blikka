import type * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as UiSchema from "effect/ui/UiSchema";
import { type AllowedContentType, MAX_PHOTO_BYTES, resolveContentType } from "@/lib/exif.ts";
import { type PutPresignedOptions, putPresignedFile, type UploadTransferError } from "@/lib/uploadTransfer.ts";
import { ApiClient, ApiError, type ResponseOf, trustedJson, unwrapEffect } from "./client.ts";
import { LiveTopicsTag } from "./live.ts";

const UPLOAD_CONCURRENCY = 4;

export type CommittedUpload = ResponseOf<"uploads.commit">["committed"][number];

export type RejectedUpload = ResponseOf<"uploads.commit">["rejected"][number];

export type PreparedUpload = ResponseOf<"uploads.prepare">["items"][number];

export type UploadFailureReason = RejectedUpload["reason"] | "upload_failed";

export type UploadBatchItem = {
  readonly topicId: string;
  readonly file: File;
};

export type UploadBatchInput = {
  readonly participantId: string;
  readonly items: ReadonlyArray<UploadBatchItem>;
};

export type FailedUploadSlot = {
  readonly topicId: string;
  readonly reason: UploadFailureReason;
};

export type UploadedSlot = {
  readonly topic_id: string;
  readonly photo_id: string;
};

export const UploadEvent = UiSchema.TaggedEnum({
  SlotProgress: { topicId: Schema.String, percent: Schema.Number },
  SlotUploaded: { topicId: Schema.String, photoId: Schema.String },
  SlotFailed: { topicId: Schema.String, reason: trustedJson<UploadFailureReason>() },
  Committing: {},
  BatchFinished: {
    committed: trustedJson<ReadonlyArray<CommittedUpload>>(),
    failed: trustedJson<ReadonlyArray<FailedUploadSlot>>(),
  },
});

export type UploadEvent = typeof UploadEvent.Type;

type ValidatedItem = {
  readonly topicId: string;
  readonly file: File;
  readonly contentType: AllowedContentType;
};

export class UploadTransfer extends Context.Service<
  UploadTransfer,
  {
    readonly put: (opts: PutPresignedOptions) => Effect.Effect<void, UploadTransferError>;
  }
>()("blikka/web/api/UploadTransfer") {
  static readonly layer = Layer.succeed(UploadTransfer, UploadTransfer.of({ put: putPresignedFile }));
}

const validateItems = (items: ReadonlyArray<UploadBatchItem>) => {
  const valid: Array<ValidatedItem> = [];
  const failed: Array<FailedUploadSlot> = [];

  for (const item of items) {
    const contentType = resolveContentType(item.file);

    if (contentType === null) {
      failed.push({ topicId: item.topicId, reason: "unsupported_format" });

      continue;
    }

    if (item.file.size <= 0 || item.file.size > MAX_PHOTO_BYTES) {
      failed.push({ topicId: item.topicId, reason: "too_large" });

      continue;
    }

    valid.push({ topicId: item.topicId, file: item.file, contentType });
  }

  return { valid, failed };
};

const prepareBatch = Effect.fn("uploads.prepareBatch")(function* (
  participantId: string,
  valid: ReadonlyArray<ValidatedItem>,
) {
  const api = yield* ApiClient;

  return yield* unwrapEffect(() =>
    api.client().POST("/portal/uploads/prepare", {
      body: {
        participant_id: participantId,
        items: valid.map((item) => ({
          topic_id: item.topicId,
          content_type: item.contentType,
          byte_size: item.file.size,
        })),
      },
    }),
  );
});

const commitBatch = Effect.fn("uploads.commitBatch")(function* (
  participantId: string,
  uploaded: ReadonlyArray<UploadedSlot>,
) {
  const api = yield* ApiClient;

  return yield* unwrapEffect(() =>
    api.client().POST("/portal/uploads/commit", {
      body: { participant_id: participantId, items: [...uploaded] },
    }),
  );
});

const transferSlot = Effect.fn("uploads.transferSlot")(function* (
  queue: Queue.Enqueue<UploadEvent, ApiError | Cause.Done>,
  slot: PreparedUpload,
  file: File,
) {
  const transfer = yield* UploadTransfer;

  return yield* transfer
    .put({
      url: slot.upload_url,
      file,
      contentType: slot.content_type,
      onProgress: (percent) => {
        Queue.offerUnsafe(queue, UploadEvent.SlotProgress({ topicId: slot.topic_id, percent }));
      },
    })
    .pipe(
      Effect.matchEffect({
        onSuccess: () =>
          Queue.offer(queue, UploadEvent.SlotUploaded({ topicId: slot.topic_id, photoId: slot.photo_id })).pipe(
            Effect.as(Result.succeed({ topic_id: slot.topic_id, photo_id: slot.photo_id })),
          ),
        onFailure: () => {
          const failedSlot: FailedUploadSlot = { topicId: slot.topic_id, reason: "upload_failed" };

          return Queue.offer(queue, UploadEvent.SlotFailed(failedSlot)).pipe(Effect.as(Result.fail(failedSlot)));
        },
      }),
    );
});

export const runUploadBatchStream = (
  input: UploadBatchInput,
): Stream.Stream<UploadEvent, ApiError, ApiClient | UploadTransfer> =>
  Stream.callback<UploadEvent, ApiError, ApiClient | UploadTransfer>(
    Effect.fn("uploads.runBatch")(function* (queue) {
      const { valid, failed } = validateItems(input.items);

      for (const item of failed) {
        yield* Queue.offer(queue, UploadEvent.SlotFailed(item));
      }

      if (valid.length === 0) {
        yield* Queue.offer(queue, UploadEvent.BatchFinished({ committed: [], failed }));
        yield* Queue.end(queue);

        return;
      }

      const { items: prepared } = yield* prepareBatch(input.participantId, valid);

      if (prepared.length === 0) {
        yield* Queue.offer(queue, UploadEvent.BatchFinished({ committed: [], failed }));
        yield* Queue.end(queue);

        return;
      }

      const fileByTopic = new Map(valid.map((item) => [item.topicId, item.file]));
      const transfers: Array<{ readonly slot: PreparedUpload; readonly file: File }> = [];

      for (const slot of prepared) {
        const file = fileByTopic.get(slot.topic_id);

        if (file) {
          transfers.push({ slot, file });
        }
      }

      const outcomes = yield* Effect.forEach(transfers, ({ slot, file }) => transferSlot(queue, slot, file), {
        concurrency: UPLOAD_CONCURRENCY,
      });

      const uploaded: Array<UploadedSlot> = [];
      const transferFailed: Array<FailedUploadSlot> = [];

      for (const outcome of outcomes) {
        Result.match(outcome, {
          onSuccess: (slot) => {
            uploaded.push(slot);
          },
          onFailure: (slot) => {
            transferFailed.push(slot);
          },
        });
      }

      const failedBeforeCommit = [...failed, ...transferFailed];

      if (uploaded.length === 0) {
        yield* Queue.offer(queue, UploadEvent.BatchFinished({ committed: [], failed: failedBeforeCommit }));
        yield* Queue.end(queue);

        return;
      }

      yield* Queue.offer(queue, UploadEvent.Committing());

      const { committed, rejected } = yield* commitBatch(input.participantId, uploaded);
      const rejectedSlots: Array<FailedUploadSlot> = [];

      for (const item of rejected) {
        const slot: FailedUploadSlot = { topicId: item.topic_id, reason: item.reason };
        rejectedSlots.push(slot);
        yield* Queue.offer(queue, UploadEvent.SlotFailed(slot));
      }

      yield* Queue.offer(
        queue,
        UploadEvent.BatchFinished({ committed, failed: [...failedBeforeCommit, ...rejectedSlots] }),
      );
      yield* Queue.end(queue);
    }),
  );

export class UploadBatch extends Command.Service<UploadBatch>()("uploads/UploadBatch", {
  args: {
    participantId: Schema.String,
    items: trustedJson<ReadonlyArray<UploadBatchItem>>(),
    deferInvalidate: Schema.optional(Schema.Boolean),
  },
  stream: true,
  mode: "queue",
  group: ["participantId"],
  success: UploadEvent,
  error: ApiError,
  invalidates: ({ deferInvalidate }) => (deferInvalidate ? [] : [LiveTopicsTag]),
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;
      const transfer = yield* UploadTransfer;

      return ({ participantId, items }) =>
        runUploadBatchStream({ participantId, items }).pipe(
          Stream.provideService(ApiClient, api),
          Stream.provideService(UploadTransfer, transfer),
        );
    }),
  );
}

export const UploadsLayer = UploadBatch.layer.pipe(Layer.provide(UploadTransfer.layer));
