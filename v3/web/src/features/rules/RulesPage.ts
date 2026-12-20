import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { CompetitionQuery } from "@/api/competitions.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { RulesEditor } from "./RulesEditor.ts";

const RetryRulesCommand = Command.make(
  "rules/RetryRules",
  { args: { organizationId: Schema.String, competitionId: Schema.String } },
  ({ organizationId, competitionId }) =>
    Effect.all(
      [OrganizationQuery.invalidate({ id: organizationId }), CompetitionQuery.invalidate({ id: competitionId })],
      { discard: true, concurrency: 2 },
    ).pipe(Effect.as(Component.noop)),
);

const RulesPageMessage = UiSchema.TaggedEnum({
  Retried: {},
});

export const RulesPage = Html.component({
  name: "RulesPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    competitionId: Schema.String,
  }),
  model: Schema.Null,
  message: RulesPageMessage,
  queries: {
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
    competition: {
      query: CompetitionQuery,
      args: ({ props }) => ({ id: props.competitionId }),
    },
  },
}).make({
  init: () => null,
  update: {
    Retried: ($) =>
      $.run(
        RetryRulesCommand.make({
          organizationId: $.props.organizationId,
          competitionId: $.props.competitionId,
        }),
      ),
  },
  view: (h) =>
    AsyncResult.match(
      AsyncResult.all({
        organization: h.queries.organization,
        competition: h.queries.competition,
      }),
      {
        onInitial: () => RoutePending(h),
        onFailure: () => RouteError(h, RulesPageMessage.Retried()),
        onSuccess: ({ value: { organization, competition } }) => {
          const canWrite = organization.permissions.includes("competitions:write");

          return h.div.style({ display: "contents" }).children(
            PageHeader(h, {
              title: "Rules",
              description:
                "Photo checks that run on the participant's device before upload and again when photos commit.",
            }),
            RulesEditor(h, {
              key: `rules-${competition.id}`,
              props: { competition, canWrite },
            }),
          );
        },
      },
    ),
});
