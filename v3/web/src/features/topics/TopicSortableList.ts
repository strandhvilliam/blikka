import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import { Collapsible } from "effect/ui/kit";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import * as View from "effect/ui/View";
import type { Class } from "@/api/classes.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Sponsor } from "@/api/sponsors.ts";
import type { Topic } from "@/api/topics.ts";
import { IconAward, IconChevronDown, IconGripVertical, IconPhoto } from "@/components/icons.ts";
import { position } from "@/lib/format.ts";
import { formatIn, zoneName } from "@/lib/timeZone.ts";
import { topicWindow } from "@/lib/topicWindow.ts";
import { TopicEditor } from "./TopicForms.ts";
import { keyboardStep, reorderItems, visualSlot } from "./TopicSortableList.logic.ts";
import {
  SORTABLE_HANDLE_ATTR,
  SORTABLE_ITEM_ATTR,
  SORTABLE_LIST_ATTR,
  SortableDragEvent,
  TopicSortableMount,
} from "./TopicSortableMount.ts";

const SortableAnnouncement = UiSchema.TaggedEnum({
  PickedUp: { id: Schema.String, position: Schema.Number, count: Schema.Number },
  Moved: { id: Schema.String, position: Schema.Number, count: Schema.Number },
  Dropped: { id: Schema.String, position: Schema.Number, count: Schema.Number },
  Cancelled: { id: Schema.String, position: Schema.Number, count: Schema.Number },
});

type SortableAnnouncement = typeof SortableAnnouncement.Type;

const DragState = Schema.Struct({
  id: Schema.String,
  from: Schema.Number,
  to: Schema.Number,
});

const KeyboardMove = Schema.Struct({
  id: Schema.String,
  from: Schema.Number,
  to: Schema.Number,
});

const TopicSortableEvents = UiSchema.TaggedEnum({
  Reordered: { from: Schema.Number, to: Schema.Number },
});

const TopicSortableMessage = UiSchema.TaggedEnum({
  Dragged: { event: SortableDragEvent },
  ClickedHandle: { id: Schema.String },
  PressedKey: { key: Schema.String },
  PressedList: {},
  ReleasedPointer: {},
  LeftList: {},
});

const HandleRef = Html.ref("TopicSortableHandle", "button");

const releasedSubscriptions = [
  HtmlSubscription.onDocument("mouseup", TopicSortableMessage.ReleasedPointer()),
  HtmlSubscription.onDocument("pointercancel", TopicSortableMessage.ReleasedPointer()),
  HtmlSubscription.onWindow("blur", TopicSortableMessage.ReleasedPointer()),
];

const TopicSortable = Html.component({
  name: "TopicSortable",
  props: Schema.Struct({
    items: Schema.Array(Schema.String),
    disabled: Schema.Boolean,
  }),
  model: Schema.Struct({
    drag: Schema.NullOr(DragState),
    keyboard: Schema.NullOr(KeyboardMove),
    announcement: Schema.NullOr(SortableAnnouncement),
    pressed: Schema.Boolean,
  }),
  message: TopicSortableMessage,
  events: TopicSortableEvents,
  restore: false,
}).make({
  init: () => ({
    drag: null,
    keyboard: null,
    announcement: null,
    pressed: false,
  }),
  subscriptions: ({ model }) => (model.pressed ? releasedSubscriptions : []),
  update: {
    Dragged: ($, { event }) =>
      Match.value(event).pipe(
        Match.discriminatorsExhaustive("_tag")({
          Started: ({ id, from }) =>
            $.props.disabled
              ? $.model
              : $.evolve({
                  drag: { id, from, to: from },
                  keyboard: null,
                  announcement: null,
                  pressed: false,
                }),
          Moved: ({ to }) => ($.model.drag === null ? $.model : $.evolve({ drag: { ...$.model.drag, to } })),
          Dropped: ({ from, to }) => {
            const next = $.evolve({ drag: null, pressed: false });

            return from === to ? next : next.emit(TopicSortableEvents.Reordered({ from, to }));
          },
          Cancelled: () => $.evolve({ drag: null, pressed: false }),
        }),
      ),
    ClickedHandle: ($, { id }) => {
      if ($.props.disabled) {
        return $.model;
      }

      const count = $.props.items.length;
      const index = $.props.items.indexOf(id);

      if (index < 0) {
        return $.model;
      }

      const active = $.model.keyboard;

      if (active === null) {
        return $.evolve({
          drag: null,
          keyboard: { id, from: index, to: index },
          announcement: SortableAnnouncement.PickedUp({ id, position: index + 1, count }),
          pressed: false,
        });
      }

      const target = id === active.id ? active.to : index;

      const dropped = $.evolve({
        keyboard: null,
        announcement: SortableAnnouncement.Dropped({ id: active.id, position: target + 1, count }),
        pressed: false,
      }).run(HtmlCommand.focus(HandleRef.at(active.id), () => Component.noop));

      return target === active.from
        ? dropped
        : dropped.emit(TopicSortableEvents.Reordered({ from: active.from, to: target }));
    },
    PressedKey: ($, { key }) => {
      const active = $.model.keyboard;

      if (active === null || $.props.disabled) {
        return $.model;
      }

      const count = $.props.items.length;

      if (key === "Escape") {
        return $.evolve({
          keyboard: null,
          announcement: SortableAnnouncement.Cancelled({ id: active.id, position: active.from + 1, count }),
          pressed: false,
        }).run(HtmlCommand.focus(HandleRef.at(active.id), () => Component.noop));
      }

      const nextTo = keyboardStep(active.to, count, key);

      if (nextTo === undefined || nextTo === active.to) {
        return $.model;
      }

      return $.evolve({
        keyboard: { ...active, to: nextTo },
        announcement: SortableAnnouncement.Moved({ id: active.id, position: nextTo + 1, count }),
      });
    },
    PressedList: ($) => $.evolve({ pressed: true }),
    ReleasedPointer: ($) => ($.model.pressed ? $.evolve({ pressed: false }) : $.model),
    LeftList: ($) => {
      const active = $.model.keyboard;

      if ($.model.pressed || active === null) {
        return $.model;
      }

      return $.evolve({
        keyboard: null,
        announcement: SortableAnnouncement.Cancelled({
          id: active.id,
          position: active.from + 1,
          count: $.props.items.length,
        }),
      });
    },
  },
  parts: (p, model) => {
    const disabled = p.props.disabled;
    const activeDrag = !disabled && model.drag !== null && p.props.items.includes(model.drag.id) ? model.drag : null;

    const activeKeyboard =
      !disabled && model.keyboard !== null && p.props.items.includes(model.keyboard.id) ? model.keyboard : null;

    const displayOrder =
      activeKeyboard !== null ? reorderItems(p.props.items, activeKeyboard.from, activeKeyboard.to) : p.props.items;

    const listPart = p.part("ul", (b) => {
      const base = b
        .attrs({
          [SORTABLE_LIST_ATTR]: "",
          "data-moving": activeDrag !== null || activeKeyboard !== null ? "" : undefined,
          "data-disabled": disabled ? "" : undefined,
        })
        .onMount(
          TopicSortableMount({
            items: displayOrder,
            disabled,
          }).pipe(Mount.map((event) => TopicSortableMessage.Dragged({ event }))),
        );

      if (activeKeyboard === null) {
        return base;
      }

      return base
        .on("mousedown", TopicSortableMessage.PressedList())
        .on("focusout", (payload) => (payload.within ? undefined : TopicSortableMessage.LeftList()));
    });

    const itemPart = p.part((b, id: string) =>
      b.attrs({
        [SORTABLE_ITEM_ATTR]: id,
        "data-grabbed": activeKeyboard?.id === id ? "" : undefined,
      }),
    );

    const handlePart = p.part("button", (b, id: string) => {
      const base = b
        .attrs({
          type: "button",
          "aria-pressed": activeKeyboard?.id === id ? "true" : "false",
          [SORTABLE_HANDLE_ATTR]: "",
          "data-grabbed": activeKeyboard?.id === id ? "" : undefined,
          "data-disabled": disabled ? "" : undefined,
        })
        .disabled(disabled)
        .ref(HandleRef.at(id))
        .on("click", TopicSortableMessage.ClickedHandle({ id }));

      if (activeKeyboard === null) {
        return base;
      }

      return base.on(
        "keydown",
        (key) => {
          if (key.composing) {
            return undefined;
          }

          if (
            key.key === "Escape" ||
            key.key === "ArrowUp" ||
            key.key === "ArrowDown" ||
            key.key === "Home" ||
            key.key === "End"
          ) {
            return TopicSortableMessage.PressedKey({ key: key.key });
          }

          return undefined;
        },
        { preventDefault: true },
      );
    });

    const statusPart = p.part((b) =>
      b.attrs({
        role: "status",
        "aria-live": "polite",
        "aria-atomic": "true",
      }),
    );

    return {
      displayOrder,
      drag: activeDrag,
      keyboard: activeKeyboard,
      announcement: model.announcement,
      list: listPart,
      item: View.wrapPart(
        itemPart,
        <B extends View.PartTarget<string> & { readonly key: (key: string) => View.PartTarget<string> }>({
          element,
          id,
        }: {
          readonly element: B;
          readonly id: string;
        }): ReturnType<B["attr"]> => itemPart(element.key(id), id),
      ),
      handle: View.wrapPart(
        handlePart,
        <B extends View.PartTarget<"button">>({
          element,
          id,
        }: {
          readonly element: B;
          readonly id: string;
        }): ReturnType<B["attr"]> => handlePart(element, id),
      ),
      status: statusPart,
    };
  },
});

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

const announcementText = (announcement: SortableAnnouncement, byId: ReadonlyMap<string, Topic>): string => {
  const name = byId.get(announcement.id)?.name ?? "Topic";

  return Match.value(announcement).pipe(
    Match.discriminatorsExhaustive("_tag")({
      PickedUp: ({ position: pos, count }) =>
        `${name} picked up at ${pos} of ${count}. Use the arrow keys to move it, and press Space or Enter to drop it.`,
      Moved: ({ position: pos, count }) => `${name} moved to ${pos} of ${count}.`,
      Dropped: ({ position: pos, count }) => `${name} dropped at ${pos} of ${count}.`,
      Cancelled: () => `${name} reorder cancelled.`,
    }),
  );
};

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

export const TopicSortableList = <M>(
  h: Html.H<M>,
  opts: {
    readonly competition: Competition;
    readonly topics: ReadonlyArray<Topic>;
    readonly classes: ReadonlyArray<Class>;
    readonly sponsors?: ReadonlyArray<Sponsor> | undefined;
    readonly order: ReadonlyArray<string>;
    readonly expandedIds: ReadonlyArray<string>;
    readonly now: Date;
    readonly opened: boolean;
    readonly canWrite: boolean;
    readonly reorderable: boolean;
    readonly onReorder: (from: number, to: number) => M;
    readonly onToggle: (id: string, open: boolean) => M;
    readonly onRequestDelete: (id: string, name: string) => M;
  },
) => {
  const { competition, topics, classes, order, expandedIds, now, opened, canWrite, reorderable } = opts;
  const sponsors = opts.sponsors ?? [];
  const sponsorById = new Map(sponsors.map((sponsor) => [sponsor.id, sponsor]));
  const reaching = classes.find((entry) => entry.first_position + entry.topic_count - 1 >= topics.length);
  const lastOfPublished = competition.published_at !== null && topics.length === 1;
  const byId = new Map(topics.map((topic) => [topic.id, topic]));

  return TopicSortable(h, {
    key: "topics-list",
    props: {
      items: order,
      disabled: !reorderable,
    },
    onEmit: {
      Reordered: ({ from, to }) => opts.onReorder(from, to),
    },
    view: (sortable) =>
      h.div.style({ display: "contents" }).children(
        sortable.list(h.ul.attr("aria-label", "Topics").class("flex flex-col gap-3")).children(
          ...sortable.displayOrder.map((id, index) => {
            const topic = byId.get(id);

            if (!topic) {
              return null;
            }

            const slot = sortable.drag !== null ? visualSlot(index, sortable.drag.from, sortable.drag.to) : index + 1;

            const coveringClasses = classes.filter(
              (entry) => slot >= entry.first_position && slot < entry.first_position + entry.topic_count,
            );

            const { timing, at, byHand, customSchedule, statusText } = topicStatus(topic, competition, now);
            const topicSponsor = topic.sponsor_id ? (sponsorById.get(topic.sponsor_id) ?? null) : null;
            const isExpanded = expandedIds.includes(topic.id);

            const itemEl = h.li
              .attr("data-slot", "sortable-list-item")
              .class(
                "overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_light-dark(rgb(0_0_0/0.03),rgb(0_0_0/0.18))] data-grabbed:border-foreground/30 data-grabbed:bg-muted/40 [@media(hover:hover)_and_(pointer:fine)]:hover:border-foreground/15",
              );

            const handleEl = h.button
              .attr("data-slot", "sortable-list-handle")
              .attr("aria-label", `Move ${topic.name}`);

            return sortable.item({ element: itemEl, id: topic.id }).children(
              Collapsible(h, {
                key: `topic-collapsible-${topic.id}`,
                props: { open: isExpanded },
                onEmit: {
                  Toggled: ({ open }) => opts.onToggle(topic.id, open),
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
                    h.div.class("flex min-h-16 items-center gap-2 px-3.5 py-3 sm:gap-3 sm:px-4").children(
                      reorderable
                        ? sortable.handle({ element: handleEl, id: topic.id }).children(IconGripVertical(h))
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
                                coveringClasses.length > 0 || topicSponsor !== null
                                  ? h.div
                                      .class(
                                        "flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground",
                                      )
                                      .children(
                                        coveringClasses.length > 0
                                          ? h.span
                                              .class("truncate")
                                              .children(coveringClasses.map((entry) => entry.name).join(" · "))
                                          : null,
                                        topicSponsor !== null
                                          ? h.span
                                              .class("inline-flex items-center gap-1 text-foreground/80")
                                              .children(IconAward(h, { size: 12 }), topicSponsor.name)
                                          : null,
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
                                  ? h.span.attr("aria-hidden", "true").class("size-1.5 rounded-full bg-leaf")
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
                                  sponsors,
                                  opened,
                                  timing,
                                  byHand,
                                  coveringClasses,
                                  deleteBlocked: undeletable(topic, lastOfPublished, reaching),
                                },
                                onEmit: {
                                  Delete: () => opts.onRequestDelete(topic.id, topic.name),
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
                                      h.dt.class("text-xs text-muted-foreground").children("Submissions"),
                                      h.dd
                                        .class("font-mono font-medium tabular-nums")
                                        .children(String(topic.submissions)),
                                    ),
                                  coveringClasses.length > 0
                                    ? h.div
                                        .class("flex flex-col gap-1")
                                        .children(
                                          h.dt.class("text-xs text-muted-foreground").children("Classes"),
                                          h.dd
                                            .class("font-medium")
                                            .children(coveringClasses.map((entry) => entry.name).join(", ")),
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
        sortable
          .status(h.div.class("sr-only"))
          .children(sortable.announcement !== null ? announcementText(sortable.announcement, byId) : ""),
      ),
  });
};
