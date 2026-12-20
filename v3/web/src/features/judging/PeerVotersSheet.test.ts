import { describe, expect, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import type { Competition } from "@/api/competitions.ts";
import { type RoundVoter, RoundVotersQuery } from "@/api/rounds.ts";
import { NowProvider } from "@/components/AppProviders.ts";
import { PeerVotersSheet } from "./PeerVotersSheet.ts";

const sampleCompetition: Competition = {
  id: "comp_1",
  organization_id: "org_1",
  name: "Golden Hour Walk 2026",
  slug: "golden-hour-walk-2026",
  description: "",
  time_zone: "Europe/Stockholm",
  opens_at: "2026-06-01T10:00:00Z",
  closes_at: "2026-06-01T18:00:00Z",
  published_at: "2026-05-01T10:00:00Z",
  topics_in_sequence: false,
  minutes_per_topic: null,
  reference_mode: "assigned",
  reference_prefix: null,
  reference_digits: 2,
  validation_rules: [],
  contact_sheet_config: null,
  created_at: "2026-05-01T10:00:00Z",
  updated_at: "2026-05-01T10:00:00Z",
};

const sampleVoters: Array<RoundVoter> = [
  { participant_id: "p_4", first_name: "Mats", last_name: "Lind", reference: 4, voted_at: null },
  { participant_id: "p_9", first_name: "Sara", last_name: "Holm", reference: 9, voted_at: null },
  {
    participant_id: "p_1",
    first_name: "Freja",
    last_name: "Lindholm",
    reference: 1,
    voted_at: "2026-06-01T10:25:00Z",
  },
];

const TestHostHarness = Html.component({
  name: "PeerVotersHarness",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    NowProvider(h, {
      key: "now",
      props: { initialNow: Date.parse("2026-06-01T10:30:00Z") },
      view: () =>
        PeerVotersSheet(h, {
          key: "voters",
          props: {
            orgSlug: "photo-club",
            competitionId: "comp_1",
            roundId: "round_1",
            competition: sampleCompetition,
            voted: 1,
            eligibleVoters: 3,
            open: true,
          },
          onEmit: {
            Closed: () => undefined,
          },
        }),
    }),
});

describe("PeerVotersSheet", () => {
  it("lists all voters with links, paginates pages, and searches via the server", async () => {
    const requests: Array<{ readonly page: number; readonly query: string }> = [];

    const TestVoters = RoundVotersQuery.toLayer(
      Effect.succeed(({ page, query }) => {
        requests.push({ page, query });

        const trimmed = query.trim().toLowerCase();

        const matching = trimmed
          ? sampleVoters.filter(
              (v) =>
                `${v.first_name} ${v.last_name}`.toLowerCase().includes(trimmed) ||
                String(v.reference).padStart(2, "0").includes(trimmed),
            )
          : sampleVoters;

        const pageSize = 2;
        const maxPage = Math.max(1, Math.ceil(matching.length / pageSize));
        const start = (page - 1) * pageSize;

        return Effect.succeed({
          items: matching.slice(start, start + pageSize),
          pagination: { total_count: matching.length, max_page: maxPage },
        });
      }),
    );

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(TestHostHarness, {});

          yield* play.expect(Locator.text("1 of 3 voted")).toHaveCount(1);
          yield* play.expect(Locator.text("33%")).toHaveCount(1);
          yield* play.expect(HtmlLocator.role("tab")).toHaveCount(0);
          yield* play
            .expect(HtmlLocator.role("link", { name: /Mats Lind/ }))
            .toHaveAttribute("href", "/dashboard/photo-club/events/golden-hour-walk-2026/participants/p_4");
          yield* play
            .expect(HtmlLocator.role("link", { name: /Sara Holm/ }))
            .toHaveAttribute("href", "/dashboard/photo-club/events/golden-hour-walk-2026/participants/p_9");
          yield* play.expect(Locator.text("Freja Lindholm")).toHaveCount(0);
          yield* play.expect(Locator.text("Shows who has voted, not their picks")).toHaveCount(1);
          yield* play.expect(Locator.text("1 / 2")).toHaveCount(1);

          yield* play.click(HtmlLocator.role("button", { name: "Next page" }));
          yield* play.expect(Locator.text("2 / 2")).toHaveCount(1);
          yield* play
            .expect(HtmlLocator.role("link", { name: /Freja Lindholm/ }))
            .toHaveAttribute("href", "/dashboard/photo-club/events/golden-hour-walk-2026/participants/p_1");
          yield* play.expect(Locator.text("Mats Lind")).toHaveCount(0);

          yield* play.type(HtmlLocator.role("searchbox", { name: "Find participant or #number" }), "09");
          yield* TestClock.adjust("250 millis");
          yield* TestHost.settle;

          yield* play.expect(Locator.text("Sara Holm")).toHaveCount(1);
          yield* play.expect(Locator.text("Freja Lindholm")).toHaveCount(0);
          expect(requests.at(-1)).toEqual({ page: 1, query: "09" });
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), TestClock.layer(), TestVoters))),
    );
  });
});
