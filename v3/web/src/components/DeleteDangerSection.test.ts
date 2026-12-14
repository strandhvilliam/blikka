import { describe, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";
import { DeleteDangerSectionView } from "./DeleteDangerSection.ts";

const DangerMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
  Confirmed: {},
});

const DangerHarness = Html.component({
  name: "DangerHarness",
  props: Schema.Struct({}),
  model: Schema.Struct({ open: Schema.Boolean, deleted: Schema.Number }),
  message: DangerMessage,
}).make({
  init: () => ({ open: false, deleted: 0 }),
  update: {
    SetOpen: ($, { open }) => $.evolve({ open }),
    Confirmed: ($) => $.evolve({ open: false, deleted: $.model.deleted + 1 }),
  },
  view: (h, model) =>
    h.div.children(
      h.span.children(`Deleted: ${model.deleted}`),
      DeleteDangerSectionView(h, {
        key: "danger-test",
        open: model.open,
        title: "Delete event",
        description: "Removes the event, its topics, and every participant.",
        triggerLabel: "Delete event",
        dialogTitle: "Delete Summer Marathon?",
        dialogDescription: "This cannot be undone.",
        confirmLabel: "Delete forever",
        onOpenChange: (open) => DangerMessage.SetOpen({ open }),
        onConfirm: DangerMessage.Confirmed(),
      }),
    ),
});

describe("DeleteDangerSectionView", () => {
  it("opens confirmation dialog on trigger click and runs confirm handler", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(DangerHarness, {});

          yield* play.expect(HtmlLocator.role("alertdialog")).toBeAbsent();
          yield* play.click(HtmlLocator.role("button", { name: "Delete event" }));
          yield* play.expect(HtmlLocator.role("alertdialog")).toHaveCount(1);
          yield* play.click(HtmlLocator.role("button", { name: "Delete forever" }));

          yield* play.expect(Locator.text("Deleted: 1")).toHaveCount(1);
        }),
      ).pipe(Effect.provide(TestHost.layer())),
    );
  });
});
