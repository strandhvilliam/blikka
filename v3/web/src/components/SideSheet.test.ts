import { describe, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";
import { SideSheetView } from "./SideSheet.ts";

const HarnessMessage = UiSchema.TaggedEnum({ SetOpen: { open: Schema.Boolean } });

const Harness = Html.component({
  name: "SideSheetHarness",
  props: Schema.Struct({}),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: HarnessMessage,
}).make({
  init: () => ({ open: false }),
  update: {
    SetOpen: ($, { open }) => $.evolve({ open }),
  },
  view: (h, model) =>
    h.div.children(
      h.button
        .attr("type", "button")
        .on("click", HarnessMessage.SetOpen({ open: true }))
        .children("Open sheet"),
      SideSheetView(h, {
        key: "test-side-sheet",
        open: model.open,
        title: "Details",
        description: "Reusable side sheet body.",
        header: h.div.children("Sticky header slot"),
        footer: h.div.children("Sticky footer slot"),
        onOpenChange: (open) => HarnessMessage.SetOpen({ open }),
        children: h.p.children("Scrollable content"),
      }),
    ),
});

describe("SideSheetView", () => {
  it("opens on trigger, renders title, header, body, and footer slots, and closes via the close button", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(Harness, {});

          yield* play.expect(Locator.text("Scrollable content")).toHaveCount(0);
          yield* play.click(HtmlLocator.role("button", { name: "Open sheet" }));

          yield* play.expect(Locator.text("Details")).toHaveCount(1);
          yield* play.expect(Locator.text("Sticky header slot")).toHaveCount(1);
          yield* play.expect(Locator.text("Scrollable content")).toHaveCount(1);
          yield* play.expect(Locator.text("Sticky footer slot")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "Close" }));
          yield* play.expect(Locator.text("Scrollable content")).toHaveCount(0);
        }),
      ).pipe(Effect.provide(TestHost.layer())),
    );
  });
});
