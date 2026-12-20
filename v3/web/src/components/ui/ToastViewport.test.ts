import { describe, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import { Toaster } from "effect/ui/kit";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";
import { AppToastProvider } from "./ToastViewport.ts";
import { toastError, toastInfo, toastSuccess, UiCommandsLayer } from "./toast.ts";

const HarnessMessage = UiSchema.TaggedEnum({
  ShowSuccess: {},
  ShowError: {},
  ShowInfo: {},
});

const ToastTrigger = Html.component({
  name: "ToastTrigger",
  model: Schema.Null,
  message: HarnessMessage,
}).make({
  init: () => null,
  update: {
    ShowSuccess: ($) => $.run(toastSuccess("Saved changes", "All photos are up to date.")),
    ShowError: ($) => $.run(toastError("Upload failed")),
    ShowInfo: ($) => $.run(toastInfo("Link copied")),
  },
  view: (h) =>
    h.div.children(
      h.button.attr("type", "button").on("click", HarnessMessage.ShowSuccess()).children("Success"),
      h.button.attr("type", "button").on("click", HarnessMessage.ShowError()).children("Error"),
      h.button.attr("type", "button").on("click", HarnessMessage.ShowInfo()).children("Info"),
    ),
});

const ToastHarness = Html.component({
  name: "ToastHarness",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => AppToastProvider(h, ToastTrigger(h, {})),
});

const TestLayer = Layer.mergeAll(TestHost.layer(), Toaster.layer, UiCommandsLayer.pipe(Layer.provide(Toaster.layer)));

describe("ToastViewport", () => {
  it("renders title, description, semantic icons, and dismisses on close click", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(ToastHarness, {});

          yield* play.expect(HtmlLocator.role("region", { name: "Notifications" })).toHaveCount(1);
          yield* play.expect(HtmlLocator.role("dialog")).toHaveCount(0);

          yield* play.click(HtmlLocator.role("button", { name: "Success" }));

          yield* play.expect(HtmlLocator.role("dialog")).toHaveCount(1);
          yield* play.expect(Locator.text("Saved changes")).toHaveCount(1);
          yield* play.expect(Locator.text("All photos are up to date.")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "Error" }));

          const errorToast = HtmlLocator.role("alertdialog", { name: "Upload failed" });
          yield* play.expect(errorToast).toHaveCount(1);
          yield* play.expect(Locator.attr("data-behind", "")).toHaveCount(1);

          yield* play.click(Locator.inside(errorToast, HtmlLocator.role("button", { name: "Dismiss" })));

          yield* play.expect(Locator.attr("data-ending-style", "")).toHaveCount(1);
          yield* play.expect(HtmlLocator.role("dialog", { name: "Saved changes" })).toHaveCount(1);
        }),
      ).pipe(Effect.provide(TestLayer)),
    );
  });
});
