import * as Cloudflare from "@alchemy.run/cloudflare";
import { RuntimeContext } from "alchemy/RuntimeContext";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { ContactSheetQueue } from "../contactSheets/ContactSheetQueue.ts";
import type { ContactSheetJob } from "../contactSheets/schemas.ts";

const MAX_QUEUE_BATCH_SIZE = 100;

export const ContactSheetsQueueResource = Cloudflare.Queues.Queue("ContactSheets");

export const contactSheetQueueFromCloudflare = (
  client: Cloudflare.Queues.WriteQueueClient,
): Layer.Layer<ContactSheetQueue> =>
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
