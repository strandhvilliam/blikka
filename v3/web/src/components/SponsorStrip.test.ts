import { describe, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import type { LiveSponsor, LiveTopicSponsor } from "@/api/live.ts";
import { SponsorStrip, TopicSponsorBadge } from "./SponsorStrip.ts";

const EmptyMessage = UiSchema.TaggedEnum({});

const StripHarness = Html.component({
  name: "SponsorStripHarness",
  props: Schema.Struct({
    sponsors: trustedJson<ReadonlyArray<LiveSponsor>>(),
    surface: Schema.Literals(["welcome", "finished", "portal"]),
  }),
  model: Schema.Struct({}),
  message: EmptyMessage,
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    h.div.children(
      SponsorStrip(h, {
        sponsors: h.props.sponsors,
        surface: h.props.surface,
      }),
    ),
});

const TopicBadgeHarness = Html.component({
  name: "TopicBadgeHarness",
  props: Schema.Struct({
    sponsor: trustedJson<LiveTopicSponsor | null>(),
    compact: Schema.Boolean,
  }),
  model: Schema.Struct({}),
  message: EmptyMessage,
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    h.div.children(
      TopicSponsorBadge(h, {
        sponsor: h.props.sponsor,
        compact: h.props.compact,
      }),
    ),
});

const dualLogoSponsor: LiveSponsor = {
  id: "sp_1",
  name: "Fujifilm Nordic",
  website_url: "https://fujifilm.com",
  logo_url: "https://media.test/fuji-light.svg",
  dark_logo_url: "https://media.test/fuji-dark.svg",
  label: "Main partner",
  featured: true,
  show_on_welcome: true,
  show_on_finished: true,
  show_on_portal: false,
};

const lightOnlySponsor: LiveSponsor = {
  id: "sp_2",
  name: "Scandinavian Photo",
  website_url: null,
  logo_url: "https://media.test/sp-light.png",
  dark_logo_url: null,
  label: "",
  featured: false,
  show_on_welcome: true,
  show_on_finished: false,
  show_on_portal: true,
};

const textOnlySponsor: LiveSponsor = {
  id: "sp_3",
  name: "Local Lab",
  website_url: null,
  logo_url: null,
  dark_logo_url: null,
  label: "Print partner",
  featured: false,
  show_on_welcome: false,
  show_on_finished: true,
  show_on_portal: false,
};

describe("SponsorStrip", () => {
  it("filters sponsors by surface and renders dual logos, plate fallback, and links", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(StripHarness, {
            sponsors: [dualLogoSponsor, lightOnlySponsor, textOnlySponsor],
            surface: "welcome",
          });

          yield* play.expect(HtmlLocator.role("link", { name: "Fujifilm Nordic" })).toHaveCount(1);
          yield* play.expect(Locator.text("Main partner")).toHaveCount(1);
          yield* play.expect(Locator.and(Locator.tag("img"), Locator.className("sponsor-logo-light"))).toHaveCount(1);
          yield* play.expect(Locator.and(Locator.tag("img"), Locator.className("sponsor-logo-dark"))).toHaveCount(1);
          yield* play.expect(Locator.className("sponsor-logo-plate")).toHaveCount(1);
          // textOnlySponsor is hidden on welcome
          yield* play.expect(Locator.text("Local Lab")).toHaveCount(0);
        }),
      ).pipe(Effect.provide(TestHost.layer())),
    );
  });

  it("renders nothing when no sponsor is enabled on the target surface", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(StripHarness, {
            sponsors: [textOnlySponsor],
            surface: "portal",
          });

          yield* play.expect(Locator.tag("section")).toHaveCount(0);
        }),
      ).pipe(Effect.provide(TestHost.layer())),
    );
  });
});

describe("TopicSponsorBadge", () => {
  it("renders full badge with link and logo, compact text, and nothing when null", async () => {
    const topicSponsor: LiveTopicSponsor = {
      id: "sp_1",
      name: "Fujifilm Nordic",
      website_url: "https://fujifilm.com",
      logo_url: "https://media.test/fuji-light.svg",
      dark_logo_url: null,
    };

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const full = yield* HtmlPlay.make(TopicBadgeHarness, { sponsor: topicSponsor, compact: false });
          yield* full.expect(Locator.tag("a")).toHaveCount(1);
          yield* full.expect(Locator.tag("img")).toHaveCount(1);

          const compact = yield* HtmlPlay.make(TopicBadgeHarness, { sponsor: topicSponsor, compact: true });
          yield* compact.expect(Locator.text("Fujifilm Nordic")).toHaveCount(1);
          yield* compact.expect(Locator.tag("img")).toHaveCount(0);

          const empty = yield* HtmlPlay.make(TopicBadgeHarness, { sponsor: null, compact: false });
          yield* empty.expect(Locator.tag("a")).toHaveCount(0);
          yield* empty.expect(Locator.tag("span")).toHaveCount(0);
        }),
      ).pipe(Effect.provide(TestHost.layer())),
    );
  });
});
