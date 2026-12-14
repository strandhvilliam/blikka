import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import { ClassesQuery } from "@/api/classes.ts";
import { CompetitionQuery } from "@/api/competitions.ts";
import { DivisionsQuery } from "@/api/divisions.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.ts";
import { IconLock } from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { NowShared } from "@/lib/now.ts";
import { ClassList, NewClass } from "./ClassList.ts";
import { DivisionList, NewDivision } from "./DivisionList.ts";

const Group = <M, R = never>(
  h: Html.H<M>,
  opts: {
    readonly title: string;
    readonly description: string;
    readonly action: UiChild<M, R>;
    readonly children: UiChild<M, R>;
  },
) =>
  h.section
    .class("flex flex-col gap-3")
    .children(
      h.div
        .class("flex flex-wrap items-end gap-x-6 gap-y-3")
        .children(
          h.div
            .class("flex min-w-[min(100%,16rem)] flex-1 flex-col gap-0.5")
            .children(
              h.h2.class("font-semibold").children(opts.title),
              h.p.class("text-sm text-muted-foreground").children(opts.description),
            ),
          opts.action,
        ),
      Card(h, { class: "overflow-hidden", children: opts.children }),
    );

export const ClassesPage = Html.component({
  name: "ClassesPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    competitionId: Schema.String,
  }),
  model: Schema.Struct({}),
  message: Schema.Never,
  reads: {
    now: NowShared,
  },
  queries: {
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
    competition: {
      query: CompetitionQuery,
      args: ({ props }) => ({ id: props.competitionId }),
    },
    classes: {
      query: ClassesQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    divisions: {
      query: DivisionsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    topics: {
      query: TopicsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
  },
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    AsyncResult.match(
      AsyncResult.all({
        organization: h.queries.organization,
        competition: h.queries.competition,
        classes: h.queries.classes,
        divisions: h.queries.divisions,
        topics: h.queries.topics,
      }),
      {
        onInitial: () => RoutePending(h),
        onFailure: () => RouteError(h),
        onSuccess: ({ value: { organization, competition, classes, divisions, topics } }) => {
          const opened = hasOpened(competition, new Date(h.reads.now));
          const canWrite = organization.permissions.includes("competitions:write") && !opened;

          return h.div.class("flex flex-col gap-8").children(
            h.div.class("flex flex-col gap-3").children(
              PageHeader(h, {
                title: "Classes and divisions",
                description: "What participants pick when they register.",
              }),
              opened
                ? h.p
                    .class("flex items-center gap-2 text-sm text-muted-foreground")
                    .children(IconLock(h, { class: "size-4" }), "Submissions have opened, so these are fixed.")
                : null,
            ),
            Group(h, {
              title: "Classes",
              description: "Each class gets only its range of topics.",
              action:
                canWrite && topics.length > 0
                  ? NewClass(h, {
                      key: "new-class",
                      props: { competitionId: competition.id, topics },
                    })
                  : null,
              children: ClassList(h, {
                key: "class-list",
                props: { competitionId: competition.id, classes, topics, canWrite },
              }),
            }),
            Group(h, {
              title: "Divisions",
              description: "Every division gets the same topics. Judging and exports can split by them.",
              action: canWrite
                ? NewDivision(h, {
                    key: "new-division",
                    props: { competitionId: competition.id },
                  })
                : null,
              children: DivisionList(h, {
                key: "division-list",
                props: { competitionId: competition.id, divisions, canWrite },
              }),
            }),
          );
        },
      },
    ),
});
