import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { ClassesQuery } from "@/api/classes.ts";
import { errorText } from "@/api/client.ts";
import { CompetitionQuery } from "@/api/competitions.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { SponsorsQuery } from "@/api/sponsors.ts";
import { DeleteTopic, TopicsQuery, UpdateTopic } from "@/api/topics.ts";
import { Card } from "@/components/Card.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { IconListNumbers, IconPlus } from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { NowShared } from "@/lib/now.ts";
import { NewTopicForm } from "./TopicForms.ts";
import { reorderItems, resolveTopicOrder } from "./TopicSortableList.logic.ts";
import { TopicSortableList } from "./TopicSortableList.ts";

const DeletingTopic = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
});

const TopicsPageMessage = UiSchema.TaggedEnum({
  SetNewTopicOpen: { open: Schema.Boolean },
  ToggledTopic: { id: Schema.String, open: Schema.Boolean },
  Reordered: { from: Schema.Number, to: Schema.Number },
  SettledMove: { error: Schema.NullOr(Schema.String) },
  RequestedDelete: { id: Schema.String, name: Schema.String },
  SetDeleteOpen: { open: Schema.Boolean },
  ConfirmedDelete: {},
  DeletedTopic: {},
  FailedDelete: { message: Schema.String },
});

export const TopicsPage = Html.component({
  name: "TopicsPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    competitionId: Schema.String,
  }),
  model: Schema.Struct({
    newTopicOpen: Schema.Boolean,
    expandedIds: Schema.Array(Schema.String),
    moved: Schema.NullOr(Schema.Array(Schema.String)),
    movedFrom: Schema.NullOr(Schema.Array(Schema.String)),
    pendingMoves: Schema.Number,
    moveError: Schema.NullOr(Schema.String),
    deleting: Schema.NullOr(DeletingTopic),
    deleteError: Schema.NullOr(Schema.String),
  }),
  message: TopicsPageMessage,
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
    topics: {
      query: TopicsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    classes: {
      query: ClassesQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    sponsors: {
      query: SponsorsQuery,
      args: ({ props }) => ({ organizationId: props.organizationId }),
    },
  },
}).make({
  init: () => ({
    newTopicOpen: false,
    expandedIds: [],
    moved: null,
    movedFrom: null,
    pendingMoves: 0,
    moveError: null,
    deleting: null,
    deleteError: null,
  }),
  update: {
    SetNewTopicOpen: ($, { open }) => $.evolve({ newTopicOpen: open }),
    ToggledTopic: ($, { id, open }) => {
      const present = $.model.expandedIds.includes(id);

      if (open && !present) {
        return $.evolve({ expandedIds: [...$.model.expandedIds, id] });
      }

      if (!open && present) {
        return $.evolve({ expandedIds: $.model.expandedIds.filter((entry) => entry !== id) });
      }

      return $.model;
    },
    Reordered: ($, { from, to }) => {
      if (!AsyncResult.isSuccess($.queries.topics)) {
        return $.model;
      }

      const serverIds = $.queries.topics.value.map((topic) => topic.id);
      const currentOrder = resolveTopicOrder(serverIds, $.model.moved, $.model.movedFrom, $.model.pendingMoves);

      if (from < 0 || from >= currentOrder.length || to < 0 || to >= currentOrder.length || from === to) {
        return $.model;
      }

      const movedId = currentOrder[from];

      if (movedId === undefined) {
        return $.model;
      }

      const next = reorderItems(currentOrder, from, to);

      return $.evolve({
        moved: next,
        movedFrom: serverIds,
        pendingMoves: $.model.pendingMoves + 1,
        moveError: null,
      }).run(
        UpdateTopic.make({
          competitionId: $.props.competitionId,
          id: movedId,
          body: { position: to + 1 },
        }).pipe(
          Command.match({
            onSuccess: () => TopicsPageMessage.SettledMove({ error: null }),
            onFailure: (cause) =>
              TopicsPageMessage.SettledMove({
                error: errorText(
                  cause,
                  { CompetitionOpen: "Submissions have opened, so the order is fixed." },
                  "Couldn't move the topic. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    SettledMove: ($, { error }) => {
      const nextPending = Math.max(0, $.model.pendingMoves - 1);

      if (error !== null) {
        return $.evolve({
          pendingMoves: nextPending,
          moved: nextPending === 0 ? null : $.model.moved,
          movedFrom: nextPending === 0 ? null : $.model.movedFrom,
          moveError: error,
        });
      }

      // Keep the optimistic order pinned until TopicsQuery finishes refetching the updated server order.
      return $.evolve({
        pendingMoves: nextPending,
        moveError: null,
      });
    },
    RequestedDelete: ($, { id, name }) => $.evolve({ deleting: { id, name }, deleteError: null }),
    SetDeleteOpen: ($, { open }) => (open ? $.model : $.evolve({ deleting: null, deleteError: null })),
    ConfirmedDelete: ($) => {
      if ($.model.deleting === null) {
        return $.model;
      }

      return $.evolve({ deleteError: null }).run(
        DeleteTopic.make({
          competitionId: $.props.competitionId,
          id: $.model.deleting.id,
        }).pipe(
          Command.match({
            onSuccess: () => TopicsPageMessage.DeletedTopic(),
            onFailure: (cause) =>
              TopicsPageMessage.FailedDelete({
                message: errorText(
                  cause,
                  {
                    CompetitionHasNoTopics: "A published event needs at least one topic.",
                    TopicHasSubmissions: "Participants have submitted to this topic, so it can't be deleted.",
                    ClassRangeInvalid: "A class covers this topic's position, so it can't be deleted.",
                    CompetitionOpen: "Submissions have opened, so topics are fixed.",
                  },
                  "Couldn't delete the topic. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    DeletedTopic: ($) => $.evolve({ deleting: null, deleteError: null }),
    FailedDelete: ($, { message }) => $.evolve({ deleteError: message }),
  },
  view: (h, model) =>
    AsyncResult.match(
      AsyncResult.all({
        organization: h.queries.organization,
        competition: h.queries.competition,
        topics: h.queries.topics,
        classes: h.queries.classes,
      }),
      {
        onInitial: () => RoutePending(h),
        onFailure: () => RouteError(h),
        onSuccess: ({ value: { organization, competition, topics, classes } }) => {
          const now = new Date(h.reads.now);
          const canWrite = organization.permissions.includes("competitions:write");
          const opened = hasOpened(competition, now);
          const serverIds = topics.map((topic) => topic.id);
          const order = resolveTopicOrder(serverIds, model.moved, model.movedFrom, model.pendingMoves);
          const reorderable = canWrite && !opened;
          const sponsors = AsyncResult.isSuccess(h.queries.sponsors) ? h.queries.sponsors.value : [];

          return h.div.class("flex flex-col gap-6").children(
            PageHeader(h, {
              title: "Topics",
              count: topics.length,
              description: opened
                ? "What participants photograph, in this order. Submissions have opened, so the topics are fixed. You can still change their times."
                : "What participants photograph, in this order. Names stay hidden from participants until a topic opens.",
              actions: reorderable
                ? UiButton(h, {
                    variant: "solid",
                    class: "ps-3 pe-3.5",
                    onClick: TopicsPageMessage.SetNewTopicOpen({ open: true }),
                    children: [IconPlus(h), "New topic"],
                  })
                : undefined,
            }),
            topics.length === 0
              ? Card(h, {
                  class: "overflow-hidden",
                  children: EmptyState(h, {
                    icon: IconListNumbers,
                    title: "No topics yet",
                    description:
                      'Add at least one to publish the event. A single theme can be one topic, such as "Open".',
                  }),
                })
              : h.div.class("flex flex-col gap-3").children(
                  TopicSortableList(h, {
                    competition,
                    topics,
                    classes,
                    sponsors,
                    order,
                    expandedIds: model.expandedIds,
                    now,
                    opened,
                    canWrite,
                    reorderable,
                    onReorder: (from, to) => TopicsPageMessage.Reordered({ from, to }),
                    onToggle: (id, open) => TopicsPageMessage.ToggledTopic({ id, open }),
                    onRequestDelete: (id, name) => TopicsPageMessage.RequestedDelete({ id, name }),
                  }),
                  FormError(h, model.moveError),
                ),
            FormDialogView(h, {
              key: "new-topic-dialog",
              open: model.newTopicOpen,
              title: "New topic",
              description: "It goes last. Drag it to change its place.",
              onOpenChange: (open) => TopicsPageMessage.SetNewTopicOpen({ open }),
              children: model.newTopicOpen
                ? NewTopicForm(h, {
                    key: "new-topic-form",
                    props: { competitionId: competition.id },
                    onEmit: {
                      Done: () => TopicsPageMessage.SetNewTopicOpen({ open: false }),
                    },
                  })
                : null,
            }),
            ConfirmDialogView(h, {
              key: "delete-topic-dialog",
              open: model.deleting !== null,
              title: model.deleting ? `Delete ${model.deleting.name}?` : "",
              description: "The topics after it move up one place.",
              action: "Delete topic",
              pending: h.isRunning(DeleteTopic),
              error: model.deleteError,
              onOpenChange: (open) => TopicsPageMessage.SetDeleteOpen({ open }),
              onConfirm: TopicsPageMessage.ConfirmedDelete(),
            }),
          );
        },
      },
    ),
});
