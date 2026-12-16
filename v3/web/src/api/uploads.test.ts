import { describe, expect, test } from "bun:test";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Result from "effect/Result";
import * as Stream from "effect/Stream";
import { UploadTransferError } from "@/lib/uploadTransfer.ts";
import { ApiClient } from "./ApiClient.ts";
import type { ApiError } from "./client.ts";
import {
  type CommittedUpload,
  type PreparedUpload,
  type RejectedUpload,
  runUploadBatchStream,
  type UploadBatchInput,
  UploadEvent,
  UploadTransfer,
} from "./uploads.ts";

const makeJpeg = (name = "photo.jpg", size = 1024) => new File([new Uint8Array(size)], name, { type: "image/jpeg" });

const makePdf = (name = "doc.pdf") => new File([new Uint8Array(64)], name, { type: "application/pdf" });

type StubPayload =
  | { readonly items: ReadonlyArray<PreparedUpload> }
  | { readonly committed: ReadonlyArray<CommittedUpload>; readonly rejected: ReadonlyArray<RejectedUpload> }
  | { readonly errorTag: string };

const jsonResponse = (body: StubPayload, status = 200) => {
  const serialized = "errorTag" in body ? JSON.stringify({ ["_tag"]: body.errorTag }) : JSON.stringify(body);

  return new Response(serialized, {
    status,
    headers: { "content-type": "application/json" },
  });
};

const makeApiLayer = (handler: (path: string, request: Request) => Promise<Response> | Response) =>
  ApiClient.layerServer({
    baseUrl: "http://api.test",
    cookie: null,
    fetcher: {
      fetch: async (request) => handler(new URL(request.url).pathname, request),
    },
  });

const committedFor = (topicId: string, photoId: string): CommittedUpload => ({
  submission_id: `sub-${photoId}`,
  topic_id: topicId,
  photo: {
    id: photoId,
    content_type: "image/jpeg",
    byte_size: 1024,
    exif: null,
    created_at: "2026-07-12T12:00:00.000Z",
  },
  created_at: "2026-07-12T12:00:00.000Z",
  updated_at: "2026-07-12T12:00:00.000Z",
});

const collectStream = (
  input: UploadBatchInput,
  apiLayer: Layer.Layer<ApiClient>,
  transferLayer: Layer.Layer<UploadTransfer>,
): Promise<{ readonly events: ReadonlyArray<UploadEvent>; readonly error: ApiError | null }> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const events: Array<UploadEvent> = [];

      const outcome = yield* runUploadBatchStream(input).pipe(
        Stream.runForEach((event) =>
          Effect.sync(() => {
            events.push(event);
          }),
        ),
        Effect.result,
      );

      return Result.match(outcome, {
        onSuccess: () => ({ events, error: null }),
        onFailure: (error) => ({ events, error }),
      });
    }).pipe(Effect.provide(Layer.mergeAll(apiLayer, transferLayer))),
  );

describe("runUploadBatchStream", () => {
  test("rejects unsupported and empty files locally without hitting prepare", async () => {
    let prepareCalled = false;

    const apiLayer = makeApiLayer(() => {
      prepareCalled = true;

      return jsonResponse({ items: [] });
    });

    const transferLayer = Layer.succeed(UploadTransfer, UploadTransfer.of({ put: () => Effect.void }));

    const { events, error } = await collectStream(
      {
        participantId: "p-1",
        items: [
          { topicId: "t-1", file: makePdf() },
          { topicId: "t-2", file: makeJpeg("empty.jpg", 0) },
        ],
      },
      apiLayer,
      transferLayer,
    );

    expect(prepareCalled).toBe(false);
    expect(error).toBeNull();
    expect(events).toEqual([
      UploadEvent.SlotFailed({ topicId: "t-1", reason: "unsupported_format" }),
      UploadEvent.SlotFailed({ topicId: "t-2", reason: "too_large" }),
      UploadEvent.BatchFinished({
        committed: [],
        failed: [
          { topicId: "t-1", reason: "unsupported_format" },
          { topicId: "t-2", reason: "too_large" },
        ],
      }),
    ]);
  });

  test("runs prepare, concurrent R2 puts with progress, and commit to completion", async () => {
    const committed: ReadonlyArray<CommittedUpload> = [committedFor("t-1", "ph-1")];

    const apiLayer = makeApiLayer((path) => {
      if (path === "/portal/uploads/prepare") {
        return jsonResponse({
          items: [
            {
              topic_id: "t-1",
              photo_id: "ph-1",
              upload_url: "https://r2.test/ph-1",
              content_type: "image/jpeg",
              expires_in: 3600,
            },
          ],
        });
      }

      if (path === "/portal/uploads/commit") {
        return jsonResponse({ committed, rejected: [] });
      }

      return jsonResponse({ items: [] }, 404);
    });

    const transferLayer = Layer.succeed(
      UploadTransfer,
      UploadTransfer.of({
        put: (opts) =>
          Effect.sync(() => {
            opts.onProgress(50);
            opts.onProgress(100);
          }),
      }),
    );

    const { events, error } = await collectStream(
      { participantId: "p-1", items: [{ topicId: "t-1", file: makeJpeg() }] },
      apiLayer,
      transferLayer,
    );

    expect(error).toBeNull();
    expect(events).toEqual([
      UploadEvent.SlotProgress({ topicId: "t-1", percent: 50 }),
      UploadEvent.SlotProgress({ topicId: "t-1", percent: 100 }),
      UploadEvent.SlotUploaded({ topicId: "t-1", photoId: "ph-1" }),
      UploadEvent.Committing(),
      UploadEvent.BatchFinished({ committed, failed: [] }),
    ]);
  });

  test("commits successful uploads and merges transfer failures with server rejections", async () => {
    const committed: ReadonlyArray<CommittedUpload> = [committedFor("t-1", "ph-1")];
    const rejected: ReadonlyArray<RejectedUpload> = [{ topic_id: "t-3", photo_id: "ph-3", reason: "topic_not_open" }];

    const apiLayer = makeApiLayer((path) => {
      if (path === "/portal/uploads/prepare") {
        return jsonResponse({
          items: [
            {
              topic_id: "t-1",
              photo_id: "ph-1",
              upload_url: "https://r2.test/ph-1",
              content_type: "image/jpeg",
              expires_in: 3600,
            },
            {
              topic_id: "t-2",
              photo_id: "ph-2",
              upload_url: "https://r2.test/ph-2",
              content_type: "image/jpeg",
              expires_in: 3600,
            },
            {
              topic_id: "t-3",
              photo_id: "ph-3",
              upload_url: "https://r2.test/ph-3",
              content_type: "image/jpeg",
              expires_in: 3600,
            },
          ],
        });
      }

      if (path === "/portal/uploads/commit") {
        return jsonResponse({ committed, rejected });
      }

      return jsonResponse({ items: [] }, 404);
    });

    const transferLayer = Layer.succeed(
      UploadTransfer,
      UploadTransfer.of({
        put: (opts) =>
          opts.url.endsWith("ph-2")
            ? Effect.fail(new UploadTransferError({ retryable: false }))
            : Effect.sync(() => {
                opts.onProgress(100);
              }),
      }),
    );

    const { events, error } = await collectStream(
      {
        participantId: "p-1",
        items: [
          { topicId: "t-1", file: makeJpeg("a.jpg") },
          { topicId: "t-2", file: makeJpeg("b.jpg") },
          { topicId: "t-3", file: makeJpeg("c.jpg") },
        ],
      },
      apiLayer,
      transferLayer,
    );

    expect(error).toBeNull();
    expect(events[events.length - 1]).toEqual(
      UploadEvent.BatchFinished({
        committed,
        failed: [
          { topicId: "t-2", reason: "upload_failed" },
          { topicId: "t-3", reason: "topic_not_open" },
        ],
      }),
    );
  });

  test("skips commit when every transfer fails", async () => {
    let commitCalled = false;

    const apiLayer = makeApiLayer((path) => {
      if (path === "/portal/uploads/prepare") {
        return jsonResponse({
          items: [
            {
              topic_id: "t-1",
              photo_id: "ph-1",
              upload_url: "https://r2.test/ph-1",
              content_type: "image/jpeg",
              expires_in: 3600,
            },
          ],
        });
      }

      if (path === "/portal/uploads/commit") {
        commitCalled = true;
      }

      return jsonResponse({ items: [] }, 404);
    });

    const transferLayer = Layer.succeed(
      UploadTransfer,
      UploadTransfer.of({ put: () => Effect.fail(new UploadTransferError({ retryable: false })) }),
    );

    const { events, error } = await collectStream(
      { participantId: "p-1", items: [{ topicId: "t-1", file: makeJpeg() }] },
      apiLayer,
      transferLayer,
    );

    expect(commitCalled).toBe(false);
    expect(error).toBeNull();
    expect(events).toEqual([
      UploadEvent.SlotFailed({ topicId: "t-1", reason: "upload_failed" }),
      UploadEvent.BatchFinished({ committed: [], failed: [{ topicId: "t-1", reason: "upload_failed" }] }),
    ]);
  });

  test("fails the stream with typed ApiError when prepare fails", async () => {
    const apiLayer = makeApiLayer(() => jsonResponse({ errorTag: "TopicNotOpen" }, 409));
    const transferLayer = Layer.succeed(UploadTransfer, UploadTransfer.of({ put: () => Effect.void }));

    const { events, error } = await collectStream(
      { participantId: "p-1", items: [{ topicId: "t-1", file: makeJpeg() }] },
      apiLayer,
      transferLayer,
    );

    expect(events).toEqual([]);
    expect(error).not.toBeNull();
    expect({ tag: error?.tag, status: error?.status }).toEqual({ tag: "TopicNotOpen", status: 409 });
  });

  test("fails the stream with typed ApiError when commit fails after upload", async () => {
    const apiLayer = makeApiLayer((path) => {
      if (path === "/portal/uploads/prepare") {
        return jsonResponse({
          items: [
            {
              topic_id: "t-1",
              photo_id: "ph-1",
              upload_url: "https://r2.test/ph-1",
              content_type: "image/jpeg",
              expires_in: 3600,
            },
          ],
        });
      }

      return jsonResponse({ errorTag: "ParticipantNotFound" }, 404);
    });

    const transferLayer = Layer.succeed(UploadTransfer, UploadTransfer.of({ put: () => Effect.void }));

    const { events, error } = await collectStream(
      { participantId: "p-1", items: [{ topicId: "t-1", file: makeJpeg() }] },
      apiLayer,
      transferLayer,
    );

    expect(events).toEqual([UploadEvent.SlotUploaded({ topicId: "t-1", photoId: "ph-1" }), UploadEvent.Committing()]);
    expect(error).not.toBeNull();
    expect({ tag: error?.tag, status: error?.status }).toEqual({ tag: "ParticipantNotFound", status: 404 });
  });

  test("interrupting the stream mid-upload interrupts in-flight transfers cleanly", async () => {
    const started = Deferred.makeUnsafe<void>();
    let interrupted = false;

    const apiLayer = makeApiLayer((path) => {
      if (path === "/portal/uploads/prepare") {
        return jsonResponse({
          items: [
            {
              topic_id: "t-1",
              photo_id: "ph-1",
              upload_url: "https://r2.test/ph-1",
              content_type: "image/jpeg",
              expires_in: 3600,
            },
          ],
        });
      }

      return jsonResponse({ items: [] }, 404);
    });

    const transferLayer = Layer.succeed(
      UploadTransfer,
      UploadTransfer.of({
        put: () =>
          Effect.gen(function* () {
            yield* Deferred.succeed(started, undefined);

            return yield* Effect.never;
          }).pipe(
            Effect.onInterrupt(() =>
              Effect.sync(() => {
                interrupted = true;
              }),
            ),
          ),
      }),
    );

    const program = Effect.gen(function* () {
      const fiber = yield* runUploadBatchStream({
        participantId: "p-1",
        items: [{ topicId: "t-1", file: makeJpeg() }],
      }).pipe(Stream.runDrain, Effect.forkChild);

      yield* Deferred.await(started);
      yield* Fiber.interrupt(fiber);
    }).pipe(Effect.provide(Layer.mergeAll(apiLayer, transferLayer)));

    await Effect.runPromise(program);

    expect(interrupted).toBe(true);
  });
});
