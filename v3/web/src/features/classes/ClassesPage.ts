import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import { ClassesQuery } from "@/api/classes.ts";
import { CompetitionQuery } from "@/api/competitions.ts";
import { DivisionsQuery } from "@/api/divisions.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { IconLock } from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { NowShared } from "@/lib/now.ts";
import { ClassList } from "./ClassList.ts";
import { DivisionList } from "./DivisionList.ts";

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

          return h.div.class("flex flex-col gap-9").children(
            PageHeader(h, {
              title: "Classes and divisions",
              actions: opened
                ? h.span
                    .attr("title", "Submissions have opened, so these are fixed.")
                    .class(
                      "inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground",
                    )
                    .children(IconLock(h, { class: "size-3.5", stroke: 2 }), "Locked after opening")
                : undefined,
            }),
            ClassList(h, {
              key: "class-list",
              props: { competitionId: competition.id, classes, topics, canWrite },
            }),
            DivisionList(h, {
              key: "division-list",
              props: { competitionId: competition.id, divisions, canWrite },
            }),
          );
        },
      },
    ),
});
