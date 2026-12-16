import * as Schema from "effect/Schema";
import type * as Html from "effect/ui/html/Html";
import { makeRadioGroup, NumberField, Select } from "effect/ui/kit";
import type { Class } from "@/api/classes.ts";
import type { Division } from "@/api/divisions.ts";
import type { Topic } from "@/api/topics.ts";
import { IconCheck } from "@/components/icons.ts";
import { UiSwitch } from "@/components/ui/kit.ts";

export const ALL_POOL = "all";

export const TargetSchema = Schema.Literals(["photo", "series"]);
export const VotersSchema = Schema.Literals(["jury", "participants"]);
export const MethodSchema = Schema.Literals(["stars5", "stars10", "pick"]);
export const SelectKeySchema = Schema.Literals(["topic", "class", "division"]);

export type Target = typeof TargetSchema.Type;

export type Voters = typeof VotersSchema.Type;

export type Method = typeof MethodSchema.Type;

export type SelectKey = typeof SelectKeySchema.Type;

const TargetRadioGroup = makeRadioGroup({ value: TargetSchema });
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
    readonly votersId: string;
    readonly methodId: string;
    readonly target: Target;
    readonly voters: Voters;
    readonly method: Method;
    readonly maxVotes: number | null;
    readonly favorite: boolean;
    readonly onTarget: (target: Target) => M;
    readonly onVoters: (voters: Voters) => M;
    readonly onMethod: (method: Method) => M;
    readonly onMaxVotes: (value: number | null) => M;
    readonly onFavorite: (favorite: boolean) => M;
  },
) => {
  const isSeries = opts.target === "series";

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
                    "A jury you invite by email",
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
    h.fieldset
      .attr("data-slot", "field-set")
      .class("flex flex-col gap-3")
      .children(
        h.legend
          .attr("data-slot", "field-legend")
          .attr("id", opts.methodId)
          .class("mb-3 text-sm font-medium")
          .children("How do they vote?"),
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
                    "Pick a shortlist",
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
                    `Rate every ${isSeries ? "series" : "photo"}, 1 to 10 stars`,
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
                                h.input.attr("data-slot", "number-input-control").attr("aria-label", "Picks per voter"),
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
      ),
  ];
};

export const NewRoundPoolFieldset = <M>(
  h: Html.H<M>,
  opts: {
    readonly isSeries: boolean;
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
  const { isSeries, topics, classes, divisions } = opts;

  if (isSeries && classes.length === 0 && divisions.length === 0) {
    return null;
  }

  return h.fieldset
    .attr("data-slot", "field-set")
    .class("flex flex-col gap-3")
    .children(
      h.legend
        .attr("data-slot", "field-legend")
        .class("mb-3 text-sm font-medium")
        .children(isSeries ? "Which series?" : "Which photos?"),
      !isSeries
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
      classes.length > 0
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
      divisions.length > 0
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
