import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import {
  ColorScheme,
  ColorSchemeMessage,
  ColorSchemeShared,
  applyColorScheme,
  persistColorScheme,
  readColorScheme,
} from "@/lib/colorScheme.ts";
import { NowShared } from "@/lib/now.ts";

const NowMessage = UiSchema.TaggedEnum({
  Ticked: { now: Schema.Number },
});

export const NowProvider = Component.define({
  name: "Now",
  props: Schema.Struct({
    initialNow: Schema.optional(Schema.Number),
  }),
  model: Schema.Number,
  message: NowMessage,
  shares: {
    key: NowShared,
    value: ({ model }) => model,
    schema: Schema.Number,
  },
}).make({
  init: ($) => $.props.initialNow ?? Date.now(),
  subscriptions: () => [
    Subscription.make(
      "clock",
      Stream.tick("1 second").pipe(Stream.mapEffect(() => Effect.sync(() => NowMessage.Ticked({ now: Date.now() })))),
    ),
  ],
  update: {
    Ticked: ($, { now }) => (now === $.model ? $.model : now),
  },
});

const PersistColorSchemeCommand = Command.make(
  "ui/PersistColorScheme",
  { args: { scheme: ColorScheme } },
  ({ scheme }) =>
    Effect.sync(() => {
      persistColorScheme(scheme);

      return Component.noop;
    }),
);

export const ColorSchemeProvider = Component.define({
  name: "ColorScheme",
  props: Schema.Struct({}),
  model: ColorScheme,
  message: ColorSchemeMessage,
  shares: {
    key: ColorSchemeShared,
    value: ({ model }) => model,
    schema: ColorScheme,
    receives: ["SetScheme"],
  },
}).make({
  init: () => "system",
  subscriptions: () => [
    Subscription.make(
      "hydrate-color-scheme",
      Stream.fromEffect(
        Effect.sync(() => {
          const scheme = readColorScheme();

          applyColorScheme(scheme);

          return ColorSchemeMessage.HydratedScheme({ scheme });
        }),
      ),
    ),
  ],
  update: {
    HydratedScheme: ($, { scheme }) => scheme,
    SetScheme: ($, { scheme }) => $.set(scheme).run(PersistColorSchemeCommand.make({ scheme })),
  },
});
