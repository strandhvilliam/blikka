import * as Schema from "effect/Schema";
import type * as Html from "effect/ui/html/Html";
import { makeRadioGroup, NumberField, Select } from "effect/ui/kit";
import type { Class } from "@/api/classes.ts";
import type { Division } from "@/api/divisions.ts";
import type { Topic } from "@/api/topics.ts";
import { IconCheck } from "@/components/icons.ts";
import { UiButton, UiSwitch } from "@/components/ui/kit.ts";
import { describeRules } from "@/lib/rounds.ts";

export const ALL_POOL = "all";

export const TargetSchema = Schema.Literals(["photo", "series"]);
export const SplitBySchema = Schema.Literals(["none", "topic", "class", "division"]);
export const VotersSchema = Schema.Literals(["jury", "participants"]);
export const MethodSchema = Schema.Literals(["stars5", "stars10", "pick"]);
export const SelectKeySchema = Schema.Literals(["topic", "class", "division"]);

export type Target = typeof TargetSchema.Type;

export type SplitBy = typeof SplitBySchema.Type;

export type Voters = typeof VotersSchema.Type;

export type Method = typeof MethodSchema.Type;

export type SelectKey = typeof SelectKeySchema.Type;

const TargetRadioGroup = makeRadioGroup({ value: TargetSchema });
const SplitByRadioGroup = makeRadioGroup({ value: SplitBySchema });
const VotersRadioGroup = makeRadioGroup({ value: VotersSchema });
const MethodRadioGroup = makeRadioGroup({ value: MethodSchema });

const targetItems = [{ value: "photo" }, { value: "series" }] as const;
const votersItems = [{ value: "jury" }, { value: "participants" }] as const;
const methodItems = [{ value: "pick" }, { value: "stars5" }, { value: "stars10" }] as const;

export const PoolSelect = <M>(
  h: Html.H<M>,
  opts: {
    readonly selectKey: SelectKey;
    readonly label: string;
    readonly all: string;
    readonly items: ReadonlyArray<{ readonly value: string; readonly label: string }>;
    readonly value: string;
    readonly open: boolean;
    readonly onOpenChange: (open: boolean) => M;
    readonly onPick: (value: string) => M;
  },
) => {
  const options = [{ value: ALL_POOL, label: opts.all }, ...opts.items];

  return h.div.attr("data-slot", "field").children(
    Select(h, {
      key: `pool-select-${opts.selectKey}`,
      props: {
        open: opts.open,
        value: opts.value,
        items: options,
      },
      onEmit: {
        RequestedOpen: () => opts.onOpenChange(true),
        RequestedClose: () => opts.onOpenChange(false),
        Picked: ({ value }) => opts.onPick(Schema.is(Schema.String)(value) ? value : ALL_POOL),
        Settled: () => undefined,
      },
      view: (select) =>
        h.div.style({ display: "contents" }).children(
          select.label(h.div.attr("data-slot", "field-label")).children(opts.label),
          select
            .trigger(h.button.attr("data-slot", "select-trigger"))
            .children(select.value(h.span.attr("data-slot", "select-value"))),
          select.backdrop(h.div.style({ margin: "0", border: "0", padding: "0", background: "transparent" })),
          select
            .positioner(
              h.div.style({ margin: "0", border: "0", padding: "0", background: "transparent", overflow: "visible" }),
            )
            ?.children(
              select.popup(h.div.attr("data-slot", "select-content")).children(
                select.list(h.div).children(
                  ...options.map((item) =>
                    select.item({ element: h.div.attr("data-slot", "select-item"), value: item.value }).children(
                      select.itemText(h.div).children(item.label),
                      select
                        .itemIndicator({
                          element: h.span.attr("data-slot", "select-item-indicator"),
                          value: item.value,
                        })
                        ?.children(IconCheck(h, { size: 14 })),
                    ),
                  ),
                ),
              ),
            ),
        ),
    }),
  );
};

export const NewRoundRulesFieldsets = <M>(
  h: Html.H<M>,
  opts: {
    readonly targetId: string;
    readonly splitId: string;
    readonly votersId: string;
    readonly methodId: string;
    readonly target: Target;
    readonly splitBy: SplitBy;
    readonly voters: Voters;
    readonly method: Method;
    readonly maxVotes: number | null;
    readonly favorite: boolean;
    readonly showMethod: boolean;
    readonly topicCount: number;
    readonly classCount: number;
    readonly divisionCount: number;
    readonly onTarget: (target: Target) => M;
    readonly onSplitBy: (splitBy: SplitBy) => M;
    readonly onVoters: (voters: Voters) => M;
    readonly onMethod: (method: Method) => M;
    readonly onMaxVotes: (value: number | null) => M;
    readonly onFavorite: (favorite: boolean) => M;
    readonly onToggleShowMethod: () => M;
  },
) => {
  const isSeries = opts.target === "series";

  const splitOptions: Array<{ readonly value: SplitBy; readonly label: string }> = [
    { value: "none", label: "All together" },
    ...(!isSeries && opts.topicCount > 1 ? [{ value: "topic" as const, label: "Separate per topic" }] : []),
    ...(opts.classCount > 0 ? [{ value: "class" as const, label: "Separate per class" }] : []),
    ...(opts.divisionCount > 0 ? [{ value: "division" as const, label: "Separate per division" }] : []),
  ];

  const currentRules =
    opts.method === "pick"
      ? { method: "pick" as const, max_votes: opts.maxVotes ?? 1, favorite: opts.favorite }
      : {
          method: "rating" as const,
          scale: opts.method === "stars10" ? (10 as const) : (5 as const),
          favorite: opts.favorite,
        };

  return [
    h.fieldset
      .attr("data-slot", "field-set")
      .class("flex flex-col gap-3")
      .children(
        h.legend
          .attr("data-slot", "field-legend")
          .attr("id", opts.targetId)
          .class("mb-3 text-sm font-medium")
          .children("What are they judging?"),
        TargetRadioGroup(h, {
          key: "target-radio",
          props: { value: opts.target, items: targetItems },
          onEmit: { Picked: ({ value }) => opts.onTarget(value) },
          view: (group) =>
            group
              .root(
                h.div
                  .attr("data-slot", "radio-group")
                  .attr("aria-labelledby", opts.targetId)
                  .class("flex flex-col gap-3"),
              )
              .children(
                h.label
                  .attr("data-slot", "label")
                  .class("flex items-center gap-2")
                  .children(
                    group.radio({ element: h.button.attr("data-slot", "radio"), value: "photo" }).children(
                      group.indicator({
                        element: h.span.attr("data-slot", "radio-indicator"),
                        value: "photo",
                      }),
                    ),
                    "Individual photos",
                  ),
                h.label
                  .attr("data-slot", "label")
                  .class("flex items-center gap-2")
                  .children(
                    group.radio({ element: h.button.attr("data-slot", "radio"), value: "series" }).children(
                      group.indicator({
                        element: h.span.attr("data-slot", "radio-indicator"),
                        value: "series",
                      }),
                    ),
                    "Participant series (contact sheet)",
                  ),
              ),
        }),
      ),
    splitOptions.length > 1
      ? h.fieldset
          .attr("data-slot", "field-set")
          .class("flex flex-col gap-3")
          .children(
            h.legend
              .attr("data-slot", "field-legend")
              .attr("id", opts.splitId)
              .class("mb-3 text-sm font-medium")
              .children("How should entries be grouped?"),
            SplitByRadioGroup(h, {
              key: "split-by-radio",
              props: { value: opts.splitBy, items: splitOptions.map((item) => ({ value: item.value })) },
              onEmit: { Picked: ({ value }) => opts.onSplitBy(value) },
              view: (group) =>
                group
                  .root(
                    h.div
                      .attr("data-slot", "radio-group")
                      .attr("aria-labelledby", opts.splitId)
                      .class("flex flex-col gap-3"),
                  )
                  .children(
                    ...splitOptions.map((item) =>
                      h.label
                        .key(item.value)
                        .attr("data-slot", "label")
                        .class("flex items-center gap-2")
                        .children(
                          group.radio({ element: h.button.attr("data-slot", "radio"), value: item.value }).children(
                            group.indicator({
                              element: h.span.attr("data-slot", "radio-indicator"),
                              value: item.value,
                            }),
                          ),
                          item.label,
                        ),
                    ),
                  ),
            }),
          )
      : null,
    h.fieldset
      .attr("data-slot", "field-set")
      .class("flex flex-col gap-3")
      .children(
        h.legend
          .attr("data-slot", "field-legend")
          .attr("id", opts.votersId)
          .class("mb-3 text-sm font-medium")
          .children("Who votes?"),
        VotersRadioGroup(h, {
          key: "voters-radio",
          props: { value: opts.voters, items: votersItems },
          onEmit: { Picked: ({ value }) => opts.onVoters(value) },
          view: (group) =>
            group
              .root(
                h.div
                  .attr("data-slot", "radio-group")
                  .attr("aria-labelledby", opts.votersId)
                  .class("flex flex-col gap-3"),
              )
              .children(
                h.label
                  .attr("data-slot", "label")
                  .class("flex items-center gap-2")
                  .children(
                    group.radio({ element: h.button.attr("data-slot", "radio"), value: "jury" }).children(
                      group.indicator({
                        element: h.span.attr("data-slot", "radio-indicator"),
                        value: "jury",
                      }),
                    ),
                    "A jury you assign on this event",
                  ),
                h.label
                  .attr("data-slot", "label")
                  .class("flex items-center gap-2")
                  .children(
                    group.radio({ element: h.button.attr("data-slot", "radio"), value: "participants" }).children(
                      group.indicator({
                        element: h.span.attr("data-slot", "radio-indicator"),
                        value: "participants",
                      }),
                    ),
                    isSeries
                      ? "The participants, on everyone else's series"
                      : "The participants, on everyone else's photos",
                  ),
              ),
        }),
      ),
    h.div.class("flex flex-col gap-3 rounded-xl border border-border bg-page/50 p-3.5").children(
      h.div.class("flex items-center justify-between gap-3").children(
        h.div
          .class("flex flex-col gap-0.5")
          .children(
            h.span.class("text-sm font-medium").children("Voting method"),
            h.span.class("text-xs text-muted-foreground").children(describeRules(currentRules)),
          ),
        UiButton(h, {
          variant: "ghost",
          onClick: opts.onToggleShowMethod(),
          children: opts.showMethod ? "Hide" : "Customize",
        }),
      ),
      opts.showMethod
        ? h.fieldset
            .attr("data-slot", "field-set")
            .class("flex flex-col gap-3 border-t border-border pt-3")
            .children(
              MethodRadioGroup(h, {
                key: "method-radio",
                props: { value: opts.method, items: methodItems },
                onEmit: { Picked: ({ value }) => opts.onMethod(value) },
                view: (group) =>
                  group
                    .root(
                      h.div
                        .attr("data-slot", "radio-group")
                        .attr("aria-labelledby", opts.methodId)
                        .class("flex flex-col gap-3"),
                    )
                    .children(
                      h.label
                        .attr("data-slot", "label")
                        .class("flex items-center gap-2")
                        .children(
                          group.radio({ element: h.button.attr("data-slot", "radio"), value: "pick" }).children(
                            group.indicator({
                              element: h.span.attr("data-slot", "radio-indicator"),
                              value: "pick",
                            }),
                          ),
                          `Pick ${isSeries ? "series" : "photos"} up to a limit`,
                        ),
                      h.label
                        .attr("data-slot", "label")
                        .class("flex items-center gap-2")
                        .children(
                          group.radio({ element: h.button.attr("data-slot", "radio"), value: "stars5" }).children(
                            group.indicator({
                              element: h.span.attr("data-slot", "radio-indicator"),
                              value: "stars5",
                            }),
                          ),
                          `Rate every ${isSeries ? "series" : "photo"}, 1 to 5 stars`,
                        ),
                      h.label
                        .attr("data-slot", "label")
                        .class("flex items-center gap-2")
                        .children(
                          group.radio({ element: h.button.attr("data-slot", "radio"), value: "stars10" }).children(
                            group.indicator({
                              element: h.span.attr("data-slot", "radio-indicator"),
                              value: "stars10",
                            }),
                          ),
                          `Rate every ${isSeries ? "series" : "photo"}, 1 to 10`,
                        ),
                    ),
              }),
              opts.method === "pick"
                ? h.div.class("ms-6 flex flex-col gap-3").children(
                    h.label
                      .attr("data-slot", "label")
                      .class("flex items-center gap-3")
                      .children(
                        "Picks per voter",
                        NumberField(h, {
                          key: "max-votes",
                          props: {
                            value: opts.maxVotes,
                            min: 1,
                            max: 100,
                            step: 1,
                          },
                          onEmit: {
                            Updated: ({ value }) => opts.onMaxVotes(value),
                            Committed: ({ value }) => opts.onMaxVotes(value),
                          },
                          view: (num) =>
                            num
                              .root(h.div.attr("data-slot", "number-input"))
                              .children(
                                num
                                  .group(h.div.attr("data-slot", "number-input-group").class("w-24"))
                                  .children(
                                    num.input(
                                      h.input
                                        .attr("data-slot", "number-input-control")
                                        .attr("aria-label", "Picks per voter"),
                                    ),
                                  ),
                              ),
                        }),
                      ),
                  )
                : null,
              h.label
                .attr("data-slot", "label")
                .class("flex items-center gap-3")
                .children(
                  UiSwitch(h, {
                    checked: opts.favorite,
                    onToggle: opts.onFavorite,
                  }),
                  "Each voter also marks one favorite",
                ),
            )
        : null,
    ),
  ];
};

export const NewRoundPoolFieldset = <M>(
  h: Html.H<M>,
  opts: {
    readonly isSeries: boolean;
    readonly splitBy: SplitBy;
    readonly topics: ReadonlyArray<Topic>;
    readonly classes: ReadonlyArray<Class>;
    readonly divisions: ReadonlyArray<Division>;
    readonly topicId: string;
    readonly classId: string;
    readonly divisionId: string;
    readonly openSelect: SelectKey | null;
    readonly onSelectOpen: (key: SelectKey, open: boolean) => M;
    readonly onPickPool: (key: SelectKey, value: string) => M;
  },
) => {
  const { isSeries, splitBy, topics, classes, divisions } = opts;
  const showTopic = !isSeries && splitBy !== "topic" && topics.length > 1;
  const showClass = splitBy !== "class" && classes.length > 0;
  const showDivision = splitBy !== "division" && divisions.length > 0;

  if (!showTopic && !showClass && !showDivision) {
    return null;
  }

  return h.fieldset
    .attr("data-slot", "field-set")
    .class("flex flex-col gap-3")
    .children(
      h.legend
        .attr("data-slot", "field-legend")
        .class("mb-3 text-sm font-medium")
        .children(isSeries ? "Filter series (optional)" : "Filter photos (optional)"),
      showTopic
        ? PoolSelect(h, {
            selectKey: "topic",
            label: "Topic",
            all: "All topics",
            items: topics.map((topic) => ({
              value: topic.id,
              label: `${topic.position}. ${topic.name}`,
            })),
            value: opts.topicId,
            open: opts.openSelect === "topic",
            onOpenChange: (open) => opts.onSelectOpen("topic", open),
            onPick: (value) => opts.onPickPool("topic", value),
          })
        : null,
      showClass
        ? PoolSelect(h, {
            selectKey: "class",
            label: "Class",
            all: "All classes",
            items: classes.map((entry) => ({ value: entry.id, label: entry.name })),
            value: opts.classId,
            open: opts.openSelect === "class",
            onOpenChange: (open) => opts.onSelectOpen("class", open),
            onPick: (value) => opts.onPickPool("class", value),
          })
        : null,
      showDivision
        ? PoolSelect(h, {
            selectKey: "division",
            label: "Division",
            all: "All divisions",
            items: divisions.map((entry) => ({ value: entry.id, label: entry.name })),
            value: opts.divisionId,
            open: opts.openSelect === "division",
            onOpenChange: (open) => opts.onSelectOpen("division", open),
            onPick: (value) => opts.onPickPool("division", value),
          })
        : null,
    );
};
