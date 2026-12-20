import { describe, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import type { Competition } from "@/api/competitions.ts";
import { CopyText } from "@/components/ui/toast.ts";
import { EventLinks } from "./EventLinks.ts";

const publishedCompetition: Competition = {
  id: "comp_1",
  organization_id: "org_1",
  slug: "by-camera-test",
  name: "By camera Test",
  description: "",
  time_zone: "Europe/Stockholm",
  published_at: "2026-12-16T10:00:00Z",
  opens_at: null,
  closes_at: null,
  topics_in_sequence: false,
  minutes_per_topic: null,
  reference_prefix: null,
  reference_digits: null,
  reference_mode: "assigned",
  validation_rules: [],
  contact_sheet_config: null,
  created_at: "2026-12-16T09:00:00Z",
  updated_at: "2026-12-16T10:00:00Z",
};

const TestCopyLayer = CopyText.toLayer(Effect.succeed(() => Effect.succeed(true)));

describe("EventLinks", () => {
  it("opens the styled EventQrDialog from the sidebar QR button and closes on Done", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(EventLinks, { competition: publishedCompetition });

          yield* play.expect(HtmlLocator.role("dialog")).toHaveCount(0);

          yield* play.click(HtmlLocator.role("button", { name: "Event QR code" }));

          yield* play.expect(HtmlLocator.role("dialog")).toHaveCount(1);
          yield* play.expect(Locator.text("Join & upload QR")).toHaveCount(1);
          yield* play.expect(Locator.text("By camera Test")).toHaveCount(1);
          yield* play.expect(Locator.text("Scan to join and upload photos.")).toHaveCount(1);
          yield* play.expect(Locator.text("/e/by-camera-test")).toHaveCount(1);
          yield* play.expect(HtmlLocator.role("button", { name: "Copy link" })).toHaveCount(1);
          yield* play.expect(HtmlLocator.role("link", { name: "Open page" })).toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "Done" }));

          yield* play.expect(HtmlLocator.role("dialog")).toHaveCount(0);
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), TestCopyLayer))),
    );
  });
});
