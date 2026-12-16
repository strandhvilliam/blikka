import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as UiSchema from "effect/ui/UiSchema";
import { type AllowedContentType, MAX_PHOTO_BYTES, resolveContentType } from "@/lib/exif.ts";
import { putPresignedFile } from "@/lib/uploadTransfer.ts";
import { ApiClient, ApiError, type ResponseOf, trustedJson, unwrapEffect } from "./client.ts";
import { LiveTopicsTag } from "./live.ts";

const UPLOAD_CONCURRENCY = 4;

export type CommittedUpload = ResponseOf<"uploads.commit">["committed"][number];

export type RejectedUpload = ResponseOf<"uploads.commit">["rejected"][number];

export type UploadFailureReason = RejectedUpload["reason"] | "upload_failed";

export type UploadBatchItem = {
  readonly topicId: string;
  readonly file: File;
};

export const UploadEvent = UiSchema.TaggedEnum({
  SlotProgress: { topicId: Schema.String, percent: Schema.Number },
  SlotUploaded: { topicId: Schema.String, photoId: Schema.String },
  SlotFailed: { topicId: Schema.String, reason: trustedJson<UploadFailureReason>() },
  Committing: {},
  BatchFinished: {
    committed: trustedJson<ReadonlyArray<CommittedUpload>>(),
    failed: trustedJson<ReadonlyArray<{ readonly topicId: string; readonly reason: UploadFailureReason }>>(),
  },
  BatchFailed: { error: trustedJson<ApiError>() },
});

export type UploadEvent = typeof UploadEvent.Type;

type ValidatedItem = {
  readonly topicId: string;
  readonly file: File;
  readonly contentType: AllowedContentType;
};

type ApiOutcome<A> = { readonly ok: true; readonly value: A } | { readonly ok: false; readonly error: ApiError };

const catchApi = <A>(effect: Effect.Effect<A, ApiError>): Effect.Effect<ApiOutcome<A>> =>
  effect.pipe(
    Effect.match({
      onSuccess: (value): ApiOutcome<A> => ({ ok: true, value }),
      onFailure: (error): ApiOutcome<A> => ({ ok: false, error }),
    }),
  );

export class UploadBatch extends Command.Service<UploadBatch>()("uploads/UploadBatch", {
  args: {
    participantId: Schema.String,
    items: trustedJson<ReadonlyArray<UploadBatchItem>>(),
  },
  stream: true,
  mode: "queue",
  group: ["participantId"],
  success: UploadEvent,
  invalidates: () => [LiveTopicsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ participantId, items }) =>
        Stream.callback<UploadEvent>((queue) =>
          Effect.gen(function* () {
            const run = Effect.gen(function* () {
              const valid: Array<ValidatedItem> = [];
              const failed: Array<{ readonly topicId: string; readonly reason: UploadFailureReason }> = [];

              for (const item of items) {
                const contentType = resolveContentType(item.file);

                if (contentType === null) {
                  failed.push({ topicId: item.topicId, reason: "unsupported_format" });
                  Queue.offerUnsafe(
                    queue,
                    UploadEvent.SlotFailed({ topicId: item.topicId, reason: "unsupported_format" }),
                  );

                  continue;
                }

                if (item.file.size <= 0 || item.file.size > MAX_PHOTO_BYTES) {
                  failed.push({ topicId: item.topicId, reason: "too_large" });
                  Queue.offerUnsafe(queue, UploadEvent.SlotFailed({ topicId: item.topicId, reason: "too_large" }));

                  continue;
                }

                valid.push({ topicId: item.topicId, file: item.file, contentType });
              }

              if (valid.length === 0) {
                Queue.offerUnsafe(queue, UploadEvent.BatchFinished({ committed: [], failed }));
                Queue.endUnsafe(queue);

                return;
              }

              const prepared = yield* catchApi(
                unwrapEffect(() =>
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
                ),
              );

              if (!prepared.ok) {
                Queue.offerUnsafe(queue, UploadEvent.BatchFailed({ error: prepared.error }));
                Queue.endUnsafe(queue);

                return;
              }

              const fileByTopic = new Map(valid.map((item) => [item.topicId, item.file]));
              const uploaded: Array<{ readonly topic_id: string; readonly photo_id: string }> = [];

              yield* Effect.forEach(
                prepared.value.items,
                (slot) =>
                  Effect.gen(function* () {
                    const file = fileByTopic.get(slot.topic_id);

                    if (!file) {
                      return;
                    }

                    const ok = yield* putPresignedFile({
                      url: slot.upload_url,
                      file,
                      contentType: slot.content_type,
                      onProgress: (percent) => {
                        Queue.offerUnsafe(queue, UploadEvent.SlotProgress({ topicId: slot.topic_id, percent }));
                      },
                    }).pipe(
                      Effect.match({
                        onSuccess: () => true,
                        onFailure: () => false,
                      }),
                    );

                    if (ok) {
                      uploaded.push({ topic_id: slot.topic_id, photo_id: slot.photo_id });
                      Queue.offerUnsafe(
                        queue,
                        UploadEvent.SlotUploaded({ topicId: slot.topic_id, photoId: slot.photo_id }),
                      );
                    } else {
                      failed.push({ topicId: slot.topic_id, reason: "upload_failed" });
                      Queue.offerUnsafe(
                        queue,
                        UploadEvent.SlotFailed({ topicId: slot.topic_id, reason: "upload_failed" }),
                      );
                    }
                  }),
                { concurrency: UPLOAD_CONCURRENCY },
              );

              if (uploaded.length === 0) {
                Queue.offerUnsafe(queue, UploadEvent.BatchFinished({ committed: [], failed }));
                Queue.endUnsafe(queue);

                return;
              }

              Queue.offerUnsafe(queue, UploadEvent.Committing());

              const committed = yield* catchApi(
                unwrapEffect(() =>
                  api.client().POST("/portal/uploads/commit", {
                    body: { participant_id: participantId, items: uploaded },
                  }),
                ),
              );

              if (!committed.ok) {
                Queue.offerUnsafe(queue, UploadEvent.BatchFailed({ error: committed.error }));
                Queue.endUnsafe(queue);

                return;
              }

              for (const rejected of committed.value.rejected) {
                failed.push({ topicId: rejected.topic_id, reason: rejected.reason });
                Queue.offerUnsafe(
                  queue,
                  UploadEvent.SlotFailed({ topicId: rejected.topic_id, reason: rejected.reason }),
                );
              }

              Queue.offerUnsafe(queue, UploadEvent.BatchFinished({ committed: committed.value.committed, failed }));

              Queue.endUnsafe(queue);
            });

            yield* Effect.forkScoped(run);
          }),
        );
    }),
  );
}

export const UploadsLayer = Layer.mergeAll(UploadBatch.layer);
