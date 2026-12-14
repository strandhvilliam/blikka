import * as Match from "effect/Match";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { Collapsible, SortableList, type SortableListAnnouncement } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { type Class, ClassesQuery } from "@/api/classes.ts";
import { errorText } from "@/api/client.ts";
import { type Competition, CompetitionQuery } from "@/api/competitions.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { DeleteTopic, type Topic, TopicsQuery, UpdateTopic } from "@/api/topics.ts";
import { Card } from "@/components/Card.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { IconChevronDown, IconGripVertical, IconListNumbers, IconPhoto, IconPlus } from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { position } from "@/lib/format.ts";
import { NowShared } from "@/lib/now.ts";
import { formatIn, zoneName } from "@/lib/timeZone.ts";
import { topicWindow } from "@/lib/topicWindow.ts";
import { NewTopicForm, TopicEditor } from "./TopicForms.ts";

// Why a topic can't be deleted, in the order the Api would refuse it.
const undeletable = (topic: Topic, lastOfPublished: boolean, reaching: Class | undefined) => {
  if (topic.submissions > 0) {
    return "Participants have submitted to it";
  }

  if (lastOfPublished) {
    return "A published event needs a topic";
  }

  if (reaching) {
    return `${reaching.name} covers topics up to ${position(reaching.first_position + reaching.topic_count - 1)}`;
  }

  return null;
};

const announcementText = (announcement: SortableListAnnouncement, byId: ReadonlyMap<string, Topic>): string => {
  const name = byId.get(announcement.id)?.name ?? "Topic";
  const { position: pos, count } = announcement;

  return Match.value(announcement._tag).pipe(
    Match.when(
      "PickedUp",
      () =>
        `${name} picked up at ${pos} of ${count}. Use the arrow keys to move it, and press Space or Enter to drop it.`,
    ),
    Match.when("Moved", () => `${name} moved to ${pos} of ${count}.`),
    Match.when("Dropped", () => `${name} dropped at ${pos} of ${count}.`),
    Match.when("Cancelled", () => `${name} reorder cancelled.`),
    Match.exhaustive,
  );
};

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

const topicStatus = (topic: Topic, competition: Competition, now: Date) => {
  const timing = topicWindow(topic, competition, now);
  const at = (iso: string) => formatIn(iso, competition.time_zone);

  // Only what the topic's own times decide can be changed here: the event's window is changed in Settings.
  const byHand =
    (timing.state === "not-open" && timing.held) ||
    timing.state === "open" ||
    (timing.state === "closed" && timing.closedByTopic);

  const customSchedule = topic.opens_at !== null || topic.closes_at !== null;

  const statusText = Match.value(timing).pipe(
    Match.discriminatorsExhaustive("state")({
      open: () => (topic.closes_at ? `Open until ${at(topic.closes_at)}` : "Open"),
      "not-open": ({ opens }) => (opens ? `Opens ${at(opens)}` : "Follows event"),
      closed: () => "Closed",
    }),
  );

  return { timing, at, byHand, customSchedule, statusText };
};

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
  },
}).make({
  init: () => ({
    newTopicOpen: false,
    expandedIds: [],
    moved: null,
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

      const currentOrder = $.model.moved ?? $.queries.topics.value.map((topic) => topic.id);

      if (from < 0 || from >= currentOrder.length || to < 0 || to >= currentOrder.length || from === to) {
        return $.model;
      }

      const next = [...currentOrder];
      const [movedId] = next.splice(from, 1);

      if (movedId === undefined) {
        return $.model;
      }

      next.splice(to, 0, movedId);

      return $.evolve({
        moved: next,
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

      return $.evolve({
        pendingMoves: nextPending,
        moved: nextPending === 0 ? null : $.model.moved,
        moveError: error,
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
          const reaching = classes.find((entry) => entry.first_position + entry.topic_count - 1 >= topics.length);
          const lastOfPublished = competition.published_at !== null && topics.length === 1;
          const byId = new Map(topics.map((topic) => [topic.id, topic]));
          const order = (model.moved ?? topics.map((topic) => topic.id)).filter((id) => byId.has(id));
          const reorderable = canWrite && !opened;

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
                  SortableList(h, {
                    key: "topics-list",
                    props: {
                      items: order,
                      disabled: !reorderable,
                    },
                    onEmit: {
                      Reordered: ({ from, to }) => TopicsPageMessage.Reordered({ from, to }),
                    },
                    view: (sortableList) => {
                      const movingId = sortableList.moving?.id;
                      const movingTopic = movingId !== undefined ? byId.get(movingId) : undefined;
                      const movingIndex = sortableList.moving !== undefined ? sortableList.moving.to : 0;

                      return h.div.style({ display: "contents" }).children(
                        sortableList.list(h.ul.attr("aria-label", "Topics").class("flex flex-col gap-3")).children(
                          ...order.map((id, index) => {
                            const topic = byId.get(id);

                            if (!topic) {
                              return null;
                            }

                            const slot = index + 1;

                            const coveringClasses = classes.filter(
                              (entry) =>
                                slot >= entry.first_position && slot < entry.first_position + entry.topic_count,
                            );

                            const { timing, at, byHand, customSchedule, statusText } = topicStatus(
                              topic,
                              competition,
                              now,
                            );

                            const isExpanded = model.expandedIds.includes(topic.id);
                            const isGrabbed = movingId === topic.id;

                            let itemEl = h.li
                              .attr("data-slot", "sortable-list-item")
                              .class(
                                "overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_light-dark(rgb(0_0_0/0.03),rgb(0_0_0/0.18))] transition-[border-color,box-shadow] duration-150 data-grabbed:border-foreground/30 data-grabbed:bg-muted/40 data-dragging:not-data-settling:bg-muted/50 [@media(hover:hover)_and_(pointer:fine)]:hover:border-foreground/15",
                              );

                            if (isGrabbed) {
                              itemEl = itemEl.attr("data-grabbed", "");
                            }

                            let handleEl = h.button
                              .attr("data-slot", "sortable-list-handle")
                              .attr("aria-label", `Move ${topic.name}`);

                            if (isGrabbed) {
                              handleEl = handleEl.attr("data-grabbed", "");
                            }

                            return sortableList.item({ element: itemEl, id: topic.id }).children(
                              Collapsible(h, {
                                key: `topic-collapsible-${topic.id}`,
                                props: { open: isExpanded },
                                onEmit: {
                                  Toggled: ({ open }) => TopicsPageMessage.ToggledTopic({ id: topic.id, open }),
                                  Settled: () => undefined,
                                },
                                view: (collapsible) => {
                                  let triggerEl = h.button
                                    .attr("data-slot", "collapsible-trigger")
                                    .class(
                                      "group flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-4 rounded-lg py-0.5 text-start",
                                    );

                                  if (collapsible.open) {
                                    triggerEl = triggerEl.attr("data-open", "");
                                  }

                                  return collapsible.root(h.div.attr("data-slot", "collapsible")).children(
                                    h.div
                                      .class("flex min-h-16 items-center gap-2 px-3.5 py-3 sm:gap-3 sm:px-4")
                                      .children(
                                        reorderable
                                          ? sortableList
                                              .handle({ element: handleEl, id: topic.id })
                                              .children(IconGripVertical(h))
                                          : null,
                                        collapsible.trigger(triggerEl).children(
                                          h.div
                                            .class("flex min-w-0 flex-1 items-center gap-3.5")
                                            .children(
                                              h.span
                                                .attr("data-position", "")
                                                .class(
                                                  "flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted font-mono text-xs font-medium text-muted-foreground tabular-nums",
                                                )
                                                .children(position(slot)),
                                              h.div
                                                .class("flex min-w-0 flex-1 flex-col gap-0.5")
                                                .children(
                                                  h.span
                                                    .class("text-[0.9375rem] font-medium text-foreground wrap-anywhere")
                                                    .children(topic.name),
                                                  coveringClasses.length > 0
                                                    ? h.span
                                                        .class("truncate text-xs text-muted-foreground")
                                                        .children(
                                                          coveringClasses.map((entry) => entry.name).join(" · "),
                                                        )
                                                    : null,
                                                ),
                                            ),
                                          h.div
                                            .class("flex shrink-0 items-center gap-3")
                                            .children(
                                              opened || topic.submissions > 0
                                                ? h.span
                                                    .class(
                                                      "hidden items-center gap-1.5 font-mono text-xs text-muted-foreground tabular-nums sm:inline-flex",
                                                    )
                                                    .children(IconPhoto(h, { size: 14 }), String(topic.submissions))
                                                : null,
                                              h.span
                                                .class(
                                                  `hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium sm:inline-flex ${
                                                    timing.state === "open"
                                                      ? "bg-leaf/12 text-leaf-ink"
                                                      : customSchedule
                                                        ? "bg-muted text-foreground"
                                                        : "bg-muted text-muted-foreground"
                                                  }`,
                                                )
                                                .children(
                                                  timing.state === "open"
                                                    ? h.span
                                                        .attr("aria-hidden", "true")
                                                        .class("size-1.5 rounded-full bg-leaf")
                                                    : null,
                                                  statusText,
                                                ),
                                            ),
                                          IconChevronDown(h, {
                                            size: 18,
                                            class:
                                              "shrink-0 text-muted-foreground transition-transform duration-200 ease-(--ease-snappy) group-data-open:rotate-180",
                                          }),
                                        ),
                                      ),
                                    collapsible
                                      .panel(
                                        h.div
                                          .attr("data-slot", "collapsible-panel")
                                          .class(
                                            "h-(--collapsible-panel-height) overflow-hidden text-foreground transition-[height] duration-200 ease-(--ease-snappy) data-starting-style:h-0 data-ending-style:h-0 motion-reduce:transition-none",
                                          ),
                                      )
                                      ?.children(
                                        h.div.class("border-t border-border bg-muted/25 px-4 py-5 sm:px-6").children(
                                          canWrite
                                            ? TopicEditor(h, {
                                                key: `topic-editor-${topic.id}`,
                                                props: {
                                                  topic,
                                                  competition,
                                                  opened,
                                                  timing,
                                                  byHand,
                                                  coveringClasses,
                                                  deleteBlocked: undeletable(topic, lastOfPublished, reaching),
                                                },
                                                onEmit: {
                                                  Delete: () =>
                                                    TopicsPageMessage.RequestedDelete({
                                                      id: topic.id,
                                                      name: topic.name,
                                                    }),
                                                },
                                              })
                                            : h.dl
                                                .class("grid gap-4 text-sm sm:grid-cols-3")
                                                .children(
                                                  h.div
                                                    .class("flex flex-col gap-1")
                                                    .children(
                                                      h.dt
                                                        .class("text-xs text-muted-foreground")
                                                        .children(`Schedule (${zoneName(competition.time_zone)})`),
                                                      h.dd
                                                        .class("font-medium")
                                                        .children(
                                                          customSchedule
                                                            ? `${topic.opens_at ? `Opens ${at(topic.opens_at)}` : "Opens with event"} · ${topic.closes_at ? `Closes ${at(topic.closes_at)}` : "Closes with event"}`
                                                            : statusText,
                                                        ),
                                                    ),
                                                  h.div
                                                    .class("flex flex-col gap-1")
                                                    .children(
                                                      h.dt
                                                        .class("text-xs text-muted-foreground")
                                                        .children("Submissions"),
                                                      h.dd
                                                        .class("font-mono font-medium tabular-nums")
                                                        .children(String(topic.submissions)),
                                                    ),
                                                  coveringClasses.length > 0
                                                    ? h.div
                                                        .class("flex flex-col gap-1")
                                                        .children(
                                                          h.dt
                                                            .class("text-xs text-muted-foreground")
                                                            .children("Classes"),
                                                          h.dd
                                                            .class("font-medium")
                                                            .children(
                                                              coveringClasses.map((entry) => entry.name).join(", "),
                                                            ),
                                                        )
                                                    : null,
                                                ),
                                        ),
                                      ),
                                  );
                                },
                              }),
                            );
                          }),
                        ),
                        movingTopic !== undefined
                          ? sortableList
                              .preview(
                                h.div
                                  .attr("data-slot", "sortable-list-item")
                                  .attr("data-drag-preview", "")
                                  .style({ border: "0", padding: "0" })
                                  .class("overflow-hidden rounded-xl border border-border bg-card"),
                              )
                              ?.children(
                                h.div.class("flex min-h-16 items-center gap-2 px-3.5 py-3 sm:gap-3 sm:px-4").children(
                                  h.span.attr("data-slot", "sortable-list-handle").children(IconGripVertical(h)),
                                  h.div.class("flex min-w-0 flex-1 items-center gap-3.5").children(
                                    h.span
                                      .attr("data-position", "")
                                      .class(
                                        "flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted font-mono text-xs font-medium text-muted-foreground tabular-nums",
                                      )
                                      .children(position(movingIndex + 1)),
                                    h.span
                                      .class("text-[0.9375rem] font-medium text-foreground wrap-anywhere")
                                      .children(movingTopic.name),
                                  ),
                                ),
                              )
                          : null,
                        sortableList
                          .status(h.div.class("sr-only"))
                          .children(
                            sortableList.announcement !== undefined
                              ? announcementText(sortableList.announcement, byId)
                              : "",
                          ),
                      );
                    },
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
