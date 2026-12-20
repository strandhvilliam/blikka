import * as Cloudflare from "@alchemy.run/cloudflare";
import { RuntimeContext } from "alchemy/RuntimeContext";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { ContactSheetJob } from "./schemas.ts";

const MAX_QUEUE_BATCH_SIZE = 100;

export const ContactSheetsQueueResource = Cloudflare.Queues.Queue("ContactSheets");

export class ContactSheetQueue extends Context.Service<
  ContactSheetQueue,
  {
    readonly enqueueBatch: (jobs: ReadonlyArray<ContactSheetJob>) => Effect.Effect<void>;
  }
>()("blikka/contactSheets/ContactSheetQueue") {
  static readonly fromCloudflare = (client: Cloudflare.Queues.WriteQueueClient) =>
    Layer.succeed(
      ContactSheetQueue,
      ContactSheetQueue.of({
        enqueueBatch: Effect.fn("ContactSheetQueue.enqueueBatch")(function* (jobs: ReadonlyArray<ContactSheetJob>) {
          if (jobs.length === 0) {
            return;
          }

          yield* Effect.forEach(
            Arr.chunksOf(jobs, MAX_QUEUE_BATCH_SIZE),
            (chunk) =>
              client.sendBatch(chunk.map((body) => ({ body }))).pipe(
                // oxlint-disable-next-line effecttsgo/strict-effect-provide -- Alchemy WorkerBridge provides RuntimeContext per event; phantom erases the type requirement
                Effect.provide(RuntimeContext.phantom),
                Effect.orDie,
              ),
            { concurrency: 1, discard: true },
          );
        }),
      }),
    );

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
