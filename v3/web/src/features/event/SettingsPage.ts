import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { type ApiError, errorText } from "@/api/client.ts";
import { CompetitionQuery, DeleteCompetition, PublishCompetition, UnpublishCompetition } from "@/api/competitions.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { DeleteDangerSectionView } from "@/components/DeleteDangerSection.ts";
import { FormError } from "@/components/FormError.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { Section } from "@/components/Section.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { AppNavigation } from "@/routes/routes.ts";
import { DetailsSection } from "./settings/DetailsSection.ts";
import { NumbersSection } from "./settings/NumbersSection.ts";
import { OrderSection } from "./settings/OrderSection.ts";
import { SubmissionsSection } from "./settings/SubmissionsSection.ts";
import { ValidationSection } from "./settings/ValidationSection.ts";

const RetrySettingsCommand = Command.make(
  "event/RetrySettings",
  { args: { organizationId: Schema.String, competitionId: Schema.String } },
  ({ organizationId, competitionId }) =>
    Effect.all(
      [
        OrganizationQuery.invalidate({ id: organizationId }),
        CompetitionQuery.invalidate({ id: competitionId }),
        TopicsQuery.invalidate({ competitionId }),
      ],
      { discard: true, concurrency: 8 },
    ).pipe(Effect.as(Component.noop)),
);

const SettingsMessage = UiSchema.TaggedEnum({
  Retried: {},
  ClickedTogglePublish: { published: Schema.Boolean },
  SucceededPublishToggle: {},
  FailedPublishToggle: { message: Schema.String },
  SetDeleteOpen: { open: Schema.Boolean },
  ConfirmedDelete: {},
  SucceededDelete: {},
  FailedDelete: {},
});

export const SettingsPage = Html.component({
  name: "SettingsPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    competitionId: Schema.String,
  }),
  model: Schema.Struct({
    publishError: Schema.NullOr(Schema.String),
    deleteOpen: Schema.Boolean,
    deleteError: Schema.NullOr(Schema.String),
  }),
  message: SettingsMessage,
  queries: {
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
    competition: {
      query: CompetitionQuery,
      args: ({ props }) => ({ id: props.competitionId }),
    },
    topics: {
      query: TopicsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
  },
}).make({
  init: () => ({
    publishError: null,
    deleteOpen: false,
    deleteError: null,
  }),
  update: {
    Retried: ($) =>
      $.run(
        RetrySettingsCommand.make({
          organizationId: $.props.organizationId,
          competitionId: $.props.competitionId,
        }),
      ),
    ClickedTogglePublish: ($, { published }) => {
      const matcher = {
        onSuccess: () => SettingsMessage.SucceededPublishToggle(),
        onFailure: (error: ApiError) =>
          SettingsMessage.FailedPublishToggle({
            message: errorText(
              error,
              { CompetitionHasNoTopics: "Add at least one topic before publishing." },
              `Couldn't ${published ? "unpublish" : "publish"} the event. Try again.`,
            ),
          }),
      };

      const step = $.evolve({ publishError: null });

      return published
        ? step.run(UnpublishCompetition.make({ id: $.props.competitionId }).pipe(Command.match(matcher)))
        : step.run(PublishCompetition.make({ id: $.props.competitionId }).pipe(Command.match(matcher)));
    },
    SucceededPublishToggle: ($) => $.evolve({ publishError: null }),
    FailedPublishToggle: ($, { message }) => $.evolve({ publishError: message }),
    SetDeleteOpen: ($, { open }) => $.evolve({ deleteOpen: open, deleteError: open ? null : $.model.deleteError }),
    ConfirmedDelete: ($) =>
      $.evolve({ deleteError: null }).run(
        DeleteCompetition.make({
          id: $.props.competitionId,
          organizationId: $.props.organizationId,
        }).pipe(
          Command.match({
            onSuccess: () => SettingsMessage.SucceededDelete(),
            onFailure: () => SettingsMessage.FailedDelete(),
          }),
        ),
      ),
    SucceededDelete: ($) =>
      $.evolve({ deleteOpen: false, deleteError: null }).run(
        AppNavigation.OrgEvents.push({ params: { organizationId: $.props.organizationId } }).pipe(Command.asNoop),
      ),
    FailedDelete: ($) => $.evolve({ deleteError: "Couldn't delete the event. Try again." }),
  },
  view: (h, model) =>
    AsyncResult.match(
      AsyncResult.all({
        organization: h.queries.organization,
        competition: h.queries.competition,
        topics: h.queries.topics,
      }),
      {
        onInitial: () => RoutePending(h),
        onFailure: () => RouteError(h, SettingsMessage.Retried()),
        onSuccess: ({ value: { organization, competition, topics } }) => {
          const canWrite = organization.permissions.includes("competitions:write");
          const published = competition.published_at !== null;
          const publishingPending = h.isRunning(PublishCompetition) || h.isRunning(UnpublishCompetition);
          const deletingPending = h.isRunning(DeleteCompetition);

          return h.div.style({ display: "contents" }).children(
            PageHeader(h, {
              title: "Configuration",
              description: "When the event runs, what participants submit, and whether it's published.",
            }),
            h.div.class("flex flex-col gap-6").children(
              DetailsSection(h, {
                key: `details-${competition.id}`,
                props: { competition, canWrite },
              }),
              SubmissionsSection(h, {
                key: `submissions-${competition.id}`,
                props: { competition, canWrite },
              }),
              NumbersSection(h, {
                key: `numbers-${competition.id}`,
                props: { competition, canWrite },
              }),
              OrderSection(h, {
                key: `order-${competition.id}`,
                props: { competition, topics, canWrite },
              }),
              ValidationSection(h, {
                key: `validation-${competition.id}`,
                props: { competition, canWrite },
              }),
              Section(h, {
                title: "Publishing",
                description: published
                  ? "The event page is live. Unpublishing hides it from participants; their registrations stay."
                  : "Only your organization can see a draft. Publish it so participants can open the event page.",
                footer: canWrite
                  ? UiButton(h, {
                      variant: published ? undefined : "solid",
                      "data-agent-confirm": published
                        ? "Hides the event page from participants"
                        : "Makes the event page live",
                      disabled: publishingPending,
                      pending: publishingPending,
                      onClick: SettingsMessage.ClickedTogglePublish({ published }),
                      children: published ? "Unpublish" : "Publish",
                    })
                  : undefined,
                children: model.publishError ? FormError(h, model.publishError) : undefined,
              }),
              canWrite
                ? DeleteDangerSectionView(h, {
                    key: `delete-event-${competition.id}`,
                    open: model.deleteOpen,
                    title: "Delete event",
                    description: "Its participants and photos go with it.",
                    triggerLabel: "Delete event",
                    dialogTitle: `Delete ${competition.name}?`,
                    dialogDescription: "Its participants and photos go with it. This can't be undone here.",
                    confirmLabel: "Delete forever",
                    pending: deletingPending,
                    error: model.deleteError,
                    onOpenChange: (open) => SettingsMessage.SetDeleteOpen({ open }),
                    onConfirm: SettingsMessage.ConfirmedDelete(),
                  })
                : null,
            ),
          );
        },
      },
    ),
});
