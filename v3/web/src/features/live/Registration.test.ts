import { afterEach, describe, expect, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Ssr from "effect/ui/html/testing/Ssr";
import * as Router from "effect/ui/Router";
import * as TestHost from "effect/ui/testing/TestHost";
import { Window } from "happy-dom";
import { ApiError, trustedJson } from "@/api/client.ts";
import { type LiveCompetition, type LiveParticipant, MyParticipantQuery } from "@/api/live.ts";
import { SignOutCommand } from "@/api/session.ts";
import { NowProvider } from "@/components/AppProviders.ts";
import { AppRoute } from "@/routes/routes.ts";
import { Registration } from "./Registration.ts";

const competition: LiveCompetition = {
  id: "comp-1",
  slug: "marathon-test",
  name: "Marathon test",
  description: "",
  organization: {
    name: "Södermalms Fotoklubb",
    avatar_url: null,
    social_avatar_url: null,
  },
  topic_count: 3,
  time_zone: "Europe/Stockholm",
  opens_at: "2026-11-05T11:00:00.000Z",
  closes_at: "2027-12-24T12:15:00.000Z",
  reference_mode: "assigned",
  reference_prefix: null,
  reference_digits: null,
  validation_rules: [],
  classes: [],
  divisions: [],
  sponsors: [],
  terms: null,
};

const participant: LiveParticipant = {
  id: "part-1",
  competition_id: "comp-1",
  reference: 1,
  first_name: "Ada",
  last_name: "Lovelace",
  email: "ada@example.com",
  class_id: null,
  division_id: null,
  created_at: "2026-11-05T11:05:00.000Z",
  updated_at: "2026-11-05T11:05:00.000Z",
  signed_in: false,
  added_in_advance: false,
};

const signOutLayer = SignOutCommand.toLayer(() => Effect.void);

const RegistrationHarness = Html.component({
  name: "RegistrationHarness",
  props: Schema.Struct({
    competition: trustedJson<LiveCompetition>(),
  }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    NowProvider(h, {
      key: "now",
      props: { initialNow: Date.parse("2026-12-16T12:00:00.000Z") },
      view: () =>
        Registration(h, {
          key: h.props.competition.id,
          props: { competition: h.props.competition, session: null },
        }),
    }),
});

const installDom = () => {
  const win = new Window();

  const previous = {
    document: globalThis.document,
    DOMParser: globalThis.DOMParser,
    window: globalThis.window,
    HTMLElement: globalThis.HTMLElement,
    Node: globalThis.Node,
  };

  Object.assign(globalThis, {
    document: win.document,
    DOMParser: win.DOMParser,
    window: win,
    HTMLElement: win.HTMLElement,
    Node: win.Node,
  });

  return () => {
    Object.assign(globalThis, previous);
    win.close();
  };
};

let cleanupDom: (() => void) | undefined;

afterEach(() => {
  cleanupDom?.();
  cleanupDom = undefined;
});

describe("Registration", () => {
  it("redirects to the live page after SSR hydration when already registered", async () => {
    cleanupDom = installDom();

    const route = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          yield* Ssr.ssr(RegistrationHarness, { competition });
          yield* TestHost.settle;

          return yield* Router.currentRoute(AppRoute);
        }),
      ).pipe(
        Effect.provide(
          Layer.mergeAll(
            TestHost.layer(),
            TestClock.layer(),
            Router.memory({ routes: AppRoute, url: "/e/marathon-test" }),
            MyParticipantQuery.toLayer(() => Effect.succeed(participant)),
            signOutLayer,
          ),
        ),
      ),
    );

    expect(AppRoute.printPath(route)).toBe("/e/marathon-test/live");
  });

  it("shows a retry card when checking registration fails and recovers on retry", async () => {
    let attempts = 0;

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(RegistrationHarness, { competition });

          yield* play.expect(HtmlLocator.role("alert")).toHaveCount(1);
          yield* play.click(HtmlLocator.role("button", { name: "Try again" }));

          yield* play.expect(HtmlLocator.role("button", { name: "Continue as guest" })).toHaveCount(1);
        }),
      ).pipe(
        Effect.provide(
          Layer.mergeAll(
            TestHost.layer(),
            Router.memory({ routes: AppRoute, url: "/e/marathon-test" }),
            MyParticipantQuery.toLayer(() => {
              attempts += 1;

              return attempts === 1 ? Effect.fail(ApiError.network(new Error("offline"))) : Effect.succeed(null);
            }),
            signOutLayer,
          ),
        ),
      ),
    );

    expect(attempts).toBe(2);
  });
});
