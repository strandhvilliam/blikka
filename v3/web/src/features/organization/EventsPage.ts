import { formatDistanceToNow } from "date-fns";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { type Competition, CompetitionsQuery } from "@/api/competitions.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { type Topic, TopicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { IconCalendarEvent, IconPlus, IconSearch } from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { SearchField } from "@/components/SearchField.ts";
import { UiButton, UiLinkButton } from "@/components/ui/kit.ts";
import { type CompetitionStatus, byStatus, competitionStatus } from "@/lib/competitionStatus.ts";
import { NowShared } from "@/lib/now.ts";
import { formatWindow } from "@/lib/timeZone.ts";
import { topicWindow } from "@/lib/topicWindow.ts";
import { AppRoute } from "@/routes/routes.ts";

const focusRing =
  "has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-ring";

const tickState = { closed: "done", open: "current", "not-open": undefined } as const;

const fromNow = (iso: string) => formatDistanceToNow(new Date(iso), { addSuffix: true });

const EventLink = <M>(h: Html.H<M>, orgSlug: string, competition: Competition, className = "") =>
  h.a
    .attr(
      "href",
      AppRoute.EventOverview.href({
        params: { orgSlug, eventSlug: competition.slug },
      }),
    )
    .class(`no-underline outline-none after:absolute after:inset-0 ${className}`)
    .children(competition.name);

const Roll = <M>(h: Html.H<M>, topics: ReadonlyArray<Topic>, competition: Competition, live: boolean, now: Date) => {
  if (topics.length === 0) {
    return null;
  }

  let open = 0;

  const ticks = topics.map((topic) => {
    const state = topicWindow(topic, competition, now).state;

    if (state === "open") {
      open += 1;
    }

    const mapped = tickState[state];
    const tick = h.span.key(topic.id);

    return mapped !== undefined ? tick.attr("data-state", mapped) : tick;
  });

  return h.div.class("mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1").children(
    h.span
      .attr("aria-hidden", "true")
      .attr("data-slot", "setup-ticks")
      .children(...ticks),
    h.span
      .class("font-mono text-[0.6875rem] text-muted-foreground")
      .children(
        live ? `${open}/${topics.length} OPEN` : `${topics.length} ${topics.length === 1 ? "TOPIC" : "TOPICS"}`,
      ),
  );
};

const Rows = <M>(h: Html.H<M>, orgSlug: string, competitions: ReadonlyArray<Competition>, year?: string) =>
  h.ul.children(
    ...competitions.map((competition) =>
      h.li
        .key(competition.id)
        .class(
          `relative flex min-h-11 items-center gap-4 border-b border-border px-4 py-2 text-sm last:border-0 hover:bg-muted/40 ${focusRing}`,
        )
        .children(
          EventLink(h, orgSlug, competition, "min-w-0 flex-1 truncate"),
          h.span
            .class(
              `shrink-0 whitespace-nowrap text-muted-foreground ${competition.opens_at || competition.closes_at ? "font-mono text-xs" : ""}`,
            )
            .children(formatWindow(competition.opens_at, competition.closes_at, competition.time_zone, year)),
        ),
    ),
  );

const EventsMessage = UiSchema.TaggedEnum({
  UpdatedSearch: { search: Schema.String },
  ResetSearch: {},
});

export const EventsPage = Html.component({
  name: "EventsPage",
  props: Schema.Struct({ organizationId: Schema.String, orgSlug: Schema.String }),
  model: Schema.Struct({ search: Schema.String }),
  message: EventsMessage,
  reads: { now: NowShared },
  queries: {
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
    competitions: {
      query: CompetitionsQuery,
      args: ({ props }) => ({ organizationId: props.organizationId }),
    },
    topics: {
      queryMany: TopicsQuery,
      args: ({ queries, reads }) => {
        if (!AsyncResult.isSuccess(queries.competitions)) {
          return [];
        }

        const now = new Date(reads.now);
        const args: Array<{ readonly competitionId: string }> = [];

        for (const competition of queries.competitions.value) {
          const status = competitionStatus(competition, now);

          if (status === "Live" || status === "Upcoming") {
            args.push({ competitionId: competition.id });
          }
        }

        return args;
      },
    },
  },
}).make({
  init: () => ({ search: "" }),
  onPropsChange: (props, previous) =>
    props.organizationId !== previous.organizationId ? EventsMessage.ResetSearch() : undefined,
  update: {
    UpdatedSearch: ($, { search }) => $.evolve({ search }),
    ResetSearch: ($) => $.evolve({ search: "" }),
  },
  view: (h, model) => {
    const orgResult = h.queries.organization;
    const competitionsResult = h.queries.competitions;

    if (AsyncResult.isFailure(orgResult) || AsyncResult.isFailure(competitionsResult)) {
      return RouteError(h);
    }

    if (!AsyncResult.isSuccess(orgResult) || !AsyncResult.isSuccess(competitionsResult)) {
      return RoutePending(h);
    }

    const organization = orgResult.value;
    const competitions = competitionsResult.value;
    const canWrite = organization.permissions.includes("competitions:write");
    const now = new Date(h.reads.now);
    const query = model.search.trim().toLocaleLowerCase();
    const shown = byStatus(competitions, now).filter((c) => c.name.toLocaleLowerCase().includes(query));
    const withStatus = (status: CompetitionStatus) => shown.filter((c) => competitionStatus(c, now) === status);

    const featured = shown.filter((c) => {
      const status = competitionStatus(c, now);

      return status === "Live" || status === "Upcoming";
    });

    const drafts = withStatus("Draft");

    const endedByYear = new Map<string, Array<Competition>>();

    for (const competition of withStatus("Ended")) {
      const closesAt = competition.closes_at;

      if (closesAt === null) {
        continue;
      }

      const year = new Intl.DateTimeFormat("en", { year: "numeric", timeZone: competition.time_zone }).format(
        new Date(closesAt),
      );

      const list = endedByYear.get(year);

      if (list) {
        list.push(competition);
      } else {
        endedByYear.set(year, [competition]);
      }
    }

    const groups: Array<{
      readonly title: string;
      readonly year: string | undefined;
      readonly competitions: ReadonlyArray<Competition>;
    }> = [
      ...(drafts.length > 0 ? [{ title: "Drafts", year: undefined, competitions: drafts }] : []),
      ...[...endedByYear].map(([year, groupCompetitions]) => ({ title: year, year, competitions: groupCompetitions })),
    ];

    return h.main.class("mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-6 md:px-8").children(
      PageHeader(h, {
        title: "Events",
        description: `Competitions, photo walks and exhibitions run by ${organization.name}.`,
        actions: canWrite
          ? UiLinkButton(h, {
              href: AppRoute.EventNew.href({ params: { orgSlug: organization.slug } }),
              variant: "solid",
              class: "ps-3 pe-3.5 no-underline",
              children: [IconPlus(h), "New event"],
            })
          : undefined,
      }),
      competitions.length === 0
        ? Card(h, {
            children: EmptyState(h, {
              icon: IconCalendarEvent,
              title: "No events yet",
              description: "Competitions, photo walks and exhibitions you create show up here.",
            }),
          })
        : h.div.style({ display: "contents" }).children(
            SearchField(h, {
              label: "Find an event",
              value: model.search,
              class: "-mb-2 sm:max-w-xs",
              onChange: (search) => EventsMessage.UpdatedSearch({ search }),
            }),
            shown.length === 0
              ? Card(h, {
                  children: EmptyState(h, {
                    icon: IconSearch,
                    title: "No events match",
                    description: "Try another name.",
                    children: UiButton(h, {
                      onClick: EventsMessage.ResetSearch(),
                      children: "Clear search",
                    }),
                  }),
                })
              : null,
            featured.length > 0
              ? h.ul.class("flex flex-col gap-3").children(
                  ...featured.map((competition) => {
                    const { opens_at, closes_at } = competition;
                    const live = competitionStatus(competition, now) === "Live";
                    const opens = opens_at ? `Opens ${fromNow(opens_at)}` : "Opens by hand";
                    const closes = closes_at ? `Closes ${fromNow(closes_at)}` : "No deadline";
                    const topicsEntry = h.queries.topics.get({ competitionId: competition.id });

                    const topics =
                      Option.isSome(topicsEntry) && AsyncResult.isSuccess(topicsEntry.value.result)
                        ? topicsEntry.value.result.value
                        : null;

                    return h.li.key(competition.id).children(
                      Card(h, {
                        class: `relative flex flex-wrap items-center gap-x-6 gap-y-1 px-5 py-4 hover:bg-muted/40 ${focusRing}`,
                        children: [
                          h.div
                            .class("flex min-w-0 flex-1 flex-col gap-0.5")
                            .children(
                              h.div
                                .class("flex min-w-0 items-center gap-2")
                                .children(
                                  live
                                    ? h.span
                                        .attr("aria-hidden", "true")
                                        .attr("data-live", "")
                                        .class("size-2 shrink-0 rounded-full bg-safelight")
                                    : null,
                                  EventLink(h, organization.slug, competition, "truncate font-medium"),
                                ),
                              h.p
                                .class("text-sm text-muted-foreground")
                                .children(
                                  live ? h.span.class("sr-only").children("Live, ") : null,
                                  live ? closes : opens,
                                ),
                              topics ? Roll(h, topics, competition, live, now) : null,
                            ),
                          opens_at || closes_at
                            ? h.p
                                .class("font-mono text-xs whitespace-nowrap text-muted-foreground")
                                .children(formatWindow(opens_at, closes_at, competition.time_zone))
                            : null,
                        ],
                      }),
                    );
                  }),
                )
              : null,
            groups.length > 0
              ? Card(h, {
                  class: "overflow-hidden",
                  children: groups.map((group) =>
                    h.section
                      .key(group.title)
                      .class("border-t border-border first:border-t-0")
                      .children(
                        h.h2
                          .class(
                            `flex h-8 items-center border-b border-border bg-page px-4 text-xs font-medium text-muted-foreground ${group.year ? "font-mono" : ""}`,
                          )
                          .children(group.title),
                        Rows(h, organization.slug, group.competitions, group.year),
                      ),
                  ),
                })
              : null,
          ),
    );
  },
});
