import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";

export const NowShared = Component.sharedKey({
  name: "Now",
  schema: Schema.Number,
});
