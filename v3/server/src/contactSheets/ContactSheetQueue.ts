import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { ContactSheetJob } from "./schemas.ts";

export class ContactSheetQueue extends Context.Service<
  ContactSheetQueue,
  {
    readonly enqueueBatch: (jobs: ReadonlyArray<ContactSheetJob>) => Effect.Effect<void>;
  }
>()("blikka/contactSheets/ContactSheetQueue") {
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
