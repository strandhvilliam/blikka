import { describe, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";
import { type Competition, CompetitionQuery, CompetitionsQuery } from "@/api/competitions.ts";
import { AcceptInvitation, ReceivedInvitationsQuery } from "@/api/invitations.ts";
import { type Organization, OrganizationQuery, OrganizationsQuery } from "@/api/organizations.ts";
import { type SessionUser, SignOutCommand } from "@/api/session.ts";
import { ColorSchemeProvider } from "@/components/AppProviders.ts";
import { CopyText, PostToast } from "@/components/ui/toast.ts";
import { AppRoute } from "@/routes/routes.ts";
import { OrganizationLayoutInner } from "./OrganizationLayout.ts";

const sampleSession: SessionUser = {
  id: "user_1",
  name: "Ada",
  email: "ada@example.com",
};

const sampleOrganization: Organization = {
  id: "org_1",
  slug: "photo-club",
  name: "Photo Club",
  avatar_url: null,
  role: "owner",
  permissions: ["competitions:read", "competitions:write"],
  created_at: "2026-05-01T10:00:00Z",
  updated_at: "2026-05-01T10:00:00Z",
};

const liveCompetition: Competition = {
  id: "comp_live",
  organization_id: "org_1",
  name: "Spring Marathon",
  slug: "spring-marathon",
  description: "",
  time_zone: "Europe/Stockholm",
  opens_at: "2020-01-01T00:00:00Z",
  closes_at: "2099-01-01T00:00:00Z",
  published_at: "2020-01-01T00:00:00Z",
  topics_in_sequence: false,
  minutes_per_topic: null,
  reference_mode: "assigned",
  reference_prefix: null,
  reference_digits: null,
  validation_rules: [],
  contact_sheet_config: null,
  created_at: "2026-05-01T10:00:00Z",
  updated_at: "2026-05-01T10:00:00Z",
};

const endedCompetition: Competition = {
  ...liveCompetition,
  id: "comp_ended",
  name: "Winter Walk",
  slug: "winter-walk",
  opens_at: "2020-01-01T00:00:00Z",
  closes_at: "2020-01-02T00:00:00Z",
};

const HarnessMessage = UiSchema.TaggedEnum({
  GoToMembers: {},
});

const makeHarness = (competitions: Array<Competition>) => {
  const Layout = OrganizationLayoutInner.pipe(
    Component.provide(
      Layer.mergeAll(
        OrganizationsQuery.toLayer(Effect.succeed(() => Effect.succeed([sampleOrganization]))),
        OrganizationQuery.toLayer(Effect.succeed(() => Effect.succeed(sampleOrganization))),
        CompetitionsQuery.toLayer(Effect.succeed(() => Effect.succeed(competitions))),
        CompetitionQuery.toLayer(
          Effect.succeed(({ id }) => Effect.succeed(competitions.find((c) => c.id === id) ?? liveCompetition)),
        ),
        ReceivedInvitationsQuery.toLayer(Effect.succeed(() => Effect.succeed([]))),
        AcceptInvitation.toLayer(
          Effect.succeed(() =>
            Effect.succeed({
              id: "mem_1",
              user_id: sampleSession.id,
              organization_id: sampleOrganization.id,
              name: sampleSession.name,
              email: sampleSession.email,
              role: "owner" as const,
              created_at: "2026-05-01T10:00:00Z",
            }),
          ),
        ),
        SignOutCommand.toLayer(Effect.succeed(() => Effect.void)),
        CopyText.toLayer(Effect.succeed(() => Effect.succeed(true))),
        PostToast.toLayer(Effect.succeed(() => Effect.void)),
      ),
    ),
  );

  return Html.component({
    name: "OrganizationLayoutHarness",
    props: Schema.Struct({
      organizationId: Schema.String,
      competitionId: Schema.optional(Schema.String),
      activeSection: Schema.String,
    }),
    model: Schema.Struct({
      competitionId: Schema.optional(Schema.String),
      activeSection: Schema.String,
    }),
    message: HarnessMessage,
  }).make({
    init: ($) =>
      $.props.competitionId !== undefined
        ? { competitionId: $.props.competitionId, activeSection: $.props.activeSection }
        : { activeSection: $.props.activeSection },
    update: {
      GoToMembers: () => ({ activeSection: "OrgMembers" }),
    },
    view: (h, model) => {
      const layout = Layout(h, {
        key: "org-layout",
        props:
          model.competitionId !== undefined
            ? {
                organizationId: h.props.organizationId,
                orgSlug: sampleOrganization.slug,
                competitionId: model.competitionId,
                eventSlug: competitions.find((c) => c.id === model.competitionId)?.slug ?? liveCompetition.slug,
                activeSection: model.activeSection,
                session: sampleSession,
              }
            : {
                organizationId: h.props.organizationId,
                orgSlug: sampleOrganization.slug,
                activeSection: model.activeSection,
                session: sampleSession,
              },
        slots: {
          content: "Page body",
        },
      });

      return ColorSchemeProvider(h, {
        key: "color-scheme",
        props: {},
        view: () =>
          h.div.children(
            layout,
            h.button.attr("type", "button").on("click", HarnessMessage.GoToMembers()).children("Switch to members"),
          ),
      });
    },
  });
};

const makeLayer = (url: string) => Layer.mergeAll(TestHost.layer(), Router.memory({ routes: AppRoute, url }));

describe("OrganizationLayout sidebar", () => {
  it("keeps the event picker and event links visible on org-only pages without highlighting an event link", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(makeHarness([endedCompetition, liveCompetition]), {
            organizationId: "org_1",
            activeSection: "OrgMembers",
          });

          const eventNav = HtmlLocator.role("navigation", { name: "Event" });
          const orgNav = HtmlLocator.role("navigation", { name: "Organization" });

          yield* play.expect(HtmlLocator.role("button", { name: /Spring Marathon/ })).toHaveCount(1);
          yield* play.expect(eventNav).toHaveCount(1);
          yield* play.expect(HtmlLocator.role("link", { name: "Judging" })).toHaveCount(1);
          yield* play.expect(HtmlLocator.role("button", { name: "Event page link" })).toHaveCount(0);
          yield* play.expect(Locator.inside(eventNav, Locator.attr("data-current", ""))).toHaveCount(0);
          yield* play.expect(Locator.inside(orgNav, Locator.attr("data-current", ""))).toHaveCount(1);
          yield* play
            .expect(Locator.inside(orgNav, HtmlLocator.role("link", { name: "Members" })))
            .toHaveAttribute("data-current", "");
        }),
      ).pipe(Effect.provide(makeLayer("/dashboard/photo-club/members"))),
    );
  });

  it("highlights the active event section and shows event links when inside an event", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(makeHarness([endedCompetition, liveCompetition]), {
            organizationId: "org_1",
            competitionId: "comp_live",
            activeSection: "EventJudging",
          });

          const eventNav = HtmlLocator.role("navigation", { name: "Event" });
          const orgNav = HtmlLocator.role("navigation", { name: "Organization" });

          yield* play.expect(HtmlLocator.role("button", { name: /Spring Marathon/ })).toHaveCount(2);
          yield* play.expect(HtmlLocator.role("button", { name: "Event page link" })).toHaveCount(2);
          yield* play
            .expect(Locator.inside(eventNav, HtmlLocator.role("link", { name: "Judging" })))
            .toHaveAttribute("data-current", "");
          yield* play.expect(Locator.inside(orgNav, Locator.attr("data-current", ""))).toHaveCount(0);
        }),
      ).pipe(Effect.provide(makeLayer("/dashboard/photo-club/events/spring-marathon/judging"))),
    );
  });

  it("remembers the last visited event when navigating to an org-only page", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(makeHarness([endedCompetition, liveCompetition]), {
            organizationId: "org_1",
            competitionId: "comp_ended",
            activeSection: "EventJudging",
          });

          yield* play.expect(HtmlLocator.role("button", { name: /Winter Walk/ })).toHaveCount(2);

          yield* play.click(HtmlLocator.role("button", { name: "Switch to members" }));

          const eventNav = HtmlLocator.role("navigation", { name: "Event" });

          yield* play.expect(HtmlLocator.role("button", { name: /Winter Walk/ })).toHaveCount(1);
          yield* play.expect(Locator.inside(eventNav, Locator.attr("data-current", ""))).toHaveCount(0);
          yield* play
            .expect(Locator.inside(eventNav, HtmlLocator.role("link", { name: "Judging" })))
            .toHaveAttribute("href", "/dashboard/photo-club/events/winter-walk/judging");
        }),
      ).pipe(Effect.provide(makeLayer("/dashboard/photo-club/events/winter-walk/judging"))),
    );
  });

  it("shows the empty state when the organization has no events", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(makeHarness([]), {
            organizationId: "org_1",
            activeSection: "OrgEvents",
          });

          yield* play.expect(HtmlLocator.role("navigation", { name: "Event" })).toHaveCount(0);
          yield* play.expect(HtmlLocator.role("link", { name: "New event" })).toHaveCount(1);
        }),
      ).pipe(Effect.provide(makeLayer("/dashboard/photo-club"))),
    );
  });
});
