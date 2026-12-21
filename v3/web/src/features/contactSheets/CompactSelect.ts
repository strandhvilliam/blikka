import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import { Select } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";

export type CompactSelectOption = {
  readonly value: string;
  readonly label: string;
  readonly meta?: string | undefined;
};

const CompactSelectMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
  Picked: { value: Schema.NullOr(Schema.String) },
});

export const CompactSelectEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.String },
});

export const CompactSelect = Html.component({
  name: "CompactSelect",
  props: Schema.Struct({
    options: trustedJson<ReadonlyArray<CompactSelectOption>>(),
    value: Schema.String,
    disabled: Schema.Boolean,
    ariaLabel: Schema.String,
    triggerClass: Schema.optional(Schema.String),
    contentClass: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: CompactSelectMessage,
  events: CompactSelectEvents,
}).make({
  init: () => ({ open: false }),
  update: {
    SetOpen: ($, { open }) => $.evolve({ open }),
    Picked: ($, { value }) =>
      value !== null
        ? $.evolve({ open: false }).emit(CompactSelectEvents.Changed({ value }))
        : $.evolve({ open: false }),
  },
  view: (h, model) => {
    const { options, value, disabled, ariaLabel, triggerClass, contentClass } = h.props;
    const selectItems = options.map((option) => ({ value: option.value, label: option.label }));

    return Select(h, {
      key: `compact-select-${ariaLabel}`,
      props: {
        open: model.open,
        disabled,
        sideOffset: 6,
        items: selectItems,
        value,
      },
      onEmit: {
        RequestedOpen: () => (disabled ? undefined : CompactSelectMessage.SetOpen({ open: true })),
        RequestedClose: () => CompactSelectMessage.SetOpen({ open: false }),
        Picked: ({ value: next }) => {
          const picked = Array.isArray(next) ? (next[0] ?? null) : next;

          return CompactSelectMessage.Picked({ value: picked });
        },
        Settled: () => undefined,
      },
      view: (select) =>
        h.div.style({ display: "contents" }).children(
          select
            .trigger(
              h.button
                .attr("data-slot", "select-trigger")
                .attr("aria-label", ariaLabel)
                .class(`h-7.5 min-w-0 w-full px-2.5 text-xs ${triggerClass ?? ""}`),
            )
            .children(select.value(h.span.attr("data-slot", "select-value").class("truncate"))),
          select.mounted
            ? select
                .positioner(
                  h.div.style({
                    margin: "0",
                    border: "0",
                    padding: "0",
                    background: "transparent",
                    overflow: "visible",
                  }),
                )
                .children(
                  select
                    .popup(h.div.attr("data-slot", "select-content").class(`max-h-72 min-w-44 ${contentClass ?? ""}`))
                    .children(
                      ...options.map((option) =>
                        select.item({ element: h.div.attr("data-slot", "select-item"), value: option.value }).children(
                          select
                            .itemText(h.div.class("min-w-0 flex-1"))
                            .children(
                              h.span
                                .class("flex w-full items-baseline justify-between gap-3")
                                .children(
                                  h.span.class("truncate").children(option.label),
                                  option.meta
                                    ? h.span
                                        .class("shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums")
                                        .children(option.meta)
                                    : null,
                                ),
                            ),
                          select.itemIndicator({
                            element: h.span.attr("data-slot", "select-item-indicator"),
                            value: option.value,
                          }),
                        ),
                      ),
                    ),
                )
            : null,
        ),
    });
  },
});
