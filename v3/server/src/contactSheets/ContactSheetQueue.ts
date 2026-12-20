import * as Cloudflare from "@alchemy.run/cloudflare";
import { RuntimeContext } from "alchemy/RuntimeContext";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import type { ContactSheetJob } from "./schemas.ts";

const MAX_QUEUE_BATCH_SIZE = 100;

export const ContactSheetsQueueResource = Cloudflare.Queues.Queue("ContactSheets");

export class ContactSheetQueueError extends Schema.TaggedError<ContactSheetQueueError>()("ContactSheetQueueError", {
  cause: Schema.Defect(),
}) {}

const RequestQueue = Context.Reference<Effect.Effect<ContactSheetQueue["Service"]>>(
  "blikka/contactSheets/RequestQueue",
  {
    defaultValue: () =>
      Effect.die(
        new ContactSheetQueueError({
          cause: new Error("ContactSheetQueue request scope is not initialized; wrap with withContactSheetQueue"),
        }),
      ),
  },
);

const makeDelegatingQueue = (
  resolveTarget: Effect.Effect<ContactSheetQueue["Service"]>,
): ContactSheetQueue["Service"] =>
  ContactSheetQueue.of({
    enqueueBatch: Effect.fn("ContactSheetQueue.enqueueBatch")(function* (jobs: ReadonlyArray<ContactSheetJob>) {
      if (jobs.length === 0) {
        return;
      }

      const target = yield* resolveTarget;

      yield* target.enqueueBatch(jobs);
    }),
  });

export class ContactSheetQueue extends Context.Service<
  ContactSheetQueue,
  {
    readonly enqueueBatch: (jobs: ReadonlyArray<ContactSheetJob>) => Effect.Effect<void>;
  }
>()("blikka/contactSheets/ContactSheetQueue") {
  static readonly layer = Layer.sync(ContactSheetQueue, () => makeDelegatingQueue(Effect.flatten(RequestQueue)));

  static readonly memory = (onEnqueue?: (jobs: ReadonlyArray<ContactSheetJob>) => void) =>
    Layer.sync(ContactSheetQueue, () =>
      ContactSheetQueue.of({
        enqueueBatch: (jobs) =>
          Effect.sync(() => {
            onEnqueue?.(jobs);
          }),
      }),
    );
}

export const withContactSheetQueue =
  (client: Cloudflare.Queues.WriteQueueClient) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const runtimeContext = yield* RuntimeContext;

      const service = ContactSheetQueue.of({
        enqueueBatch: Effect.fn("ContactSheetQueue.sendBatch")(function* (jobs: ReadonlyArray<ContactSheetJob>) {
          const chunks: Array<ReadonlyArray<ContactSheetJob>> = [];

          for (let index = 0; index < jobs.length; index += MAX_QUEUE_BATCH_SIZE) {
            chunks.push(jobs.slice(index, index + MAX_QUEUE_BATCH_SIZE));
          }

          yield* Effect.forEach(
            chunks,
            (chunk) =>
              client.sendBatch(chunk.map((body) => ({ body }))).pipe(
                // oxlint-disable-next-line anti-slop/no-reprovide-ambient-service -- bridges Alchemy RuntimeContext into per-request Queue binding
                Effect.provideService(RuntimeContext, runtimeContext),
                Effect.orDie,
              ),
            { concurrency: 1, discard: true },
          );
        }),
      });

      return yield* Effect.provideService(effect, RequestQueue, Effect.succeed(service));
    });
