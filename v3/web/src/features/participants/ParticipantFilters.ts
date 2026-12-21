import { ValidationStatus } from "@blikka/photos/validate";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import { Select } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import type { ParticipantStatus } from "@/api/participants.ts";
import { Counter } from "@/components/Counter.ts";

export const ALL = "all";
const NONE = "none";

export type StatusFilterOption = {
  readonly value: ParticipantStatus | typeof ALL;
  readonly label: string;
  readonly count: number;
};

const ParticipantStatusSchema = Schema.Literals(["not_registered", "not_started", "working", "finished"]);

const StatusFilterMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
  Picked: { value: Schema.NullOr(Schema.String) },
});

export const StatusFilterEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.NullOr(ParticipantStatusSchema) },
});

export const StatusFilter = Html.component({
  name: "StatusFilter",
  props: Schema.Struct({
    options: trustedJson<ReadonlyArray<StatusFilterOption>>(),
    value: trustedJson<ParticipantStatus | typeof ALL>(),
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: StatusFilterMessage,
  events: StatusFilterEvents,
}).make({
  init: () => ({ open: false }),
  update: {
    SetOpen: ($, { open }) => $.evolve({ open }),
    Picked: ($, { value }) => {
      const picked = $.props.options.find((option) => option.value === value)?.value;
      const next = picked === undefined || picked === ALL ? null : picked;

      return $.evolve({ open: false }).emit(StatusFilterEvents.Changed({ value: next }));
    },
  },
  view: (h, model) => {
    const { options, value } = h.props;
    const selectItems = options.map((option) => ({ value: option.value, label: option.label }));

    return Select(h, {
      key: "status-filter-select",
      props: {
        open: model.open,
        sideOffset: 6,
        items: selectItems,
        value,
      },
      onEmit: {
        RequestedOpen: () => StatusFilterMessage.SetOpen({ open: true }),
        RequestedClose: () => StatusFilterMessage.SetOpen({ open: false }),
        Picked: ({ value: next }) => {
          const picked = Array.isArray(next) ? (next[0] ?? null) : next;

          return StatusFilterMessage.Picked({ value: picked });
        },
        Settled: () => undefined,
      },
      view: (select) =>
        h.div.style({ display: "contents" }).children(
          select
            .trigger(h.button.attr("data-slot", "select-trigger").attr("aria-label", "Status").class("w-auto min-w-36"))
            .children(select.value(h.span.attr("data-slot", "select-value"))),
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
                  select.popup(h.div.attr("data-slot", "select-content")).children(
                    ...options.map((option) =>
                      select.item({ element: h.div.attr("data-slot", "select-item"), value: option.value }).children(
                        select
                          .itemText(h.div.class("flex-1"))
                          .children(
                            h.span
                              .class("flex w-full items-baseline justify-between gap-6")
                              .children(
                                option.label,
                                h.span
                                  .class("ms-1 font-mono text-xs text-muted-foreground tabular-nums")
                                  .children(Counter(h, option.count)),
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

export type ValidationFilterOption = {
  readonly value: ValidationStatus | typeof ALL;
  readonly label: string;
  readonly count: number;
};

const GroupFilterMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
  Picked: { value: Schema.NullOr(Schema.String) },
});

export const GroupFilterEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.NullOr(Schema.String) },
});

export const GroupFilter = Html.component({
  name: "GroupFilter",
  props: Schema.Struct({
    label: Schema.String,
    all: Schema.String,
    none: Schema.String,
    items: trustedJson<ReadonlyArray<{ readonly id: string; readonly name: string }>>(),
    value: Schema.String,
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: GroupFilterMessage,
  events: GroupFilterEvents,
}).make({
  init: () => ({ open: false }),
  update: {
    SetOpen: ($, { open }) => $.evolve({ open }),
    Picked: ($, { value }) =>
      $.evolve({ open: false }).emit(
        GroupFilterEvents.Changed({ value: value !== null && value !== ALL ? value : null }),
      ),
  },
  view: (h, model) => {
    const { label, all, none, items, value } = h.props;

    const options = [
      { value: ALL, label: all },
      ...items.map((item) => ({ value: item.id, label: item.name })),
      { value: NONE, label: none },
    ];

    return Select(h, {
      key: `group-filter-${label}`,
      props: {
        open: model.open,
        sideOffset: 6,
        items: options,
        value,
      },
      onEmit: {
        RequestedOpen: () => GroupFilterMessage.SetOpen({ open: true }),
        RequestedClose: () => GroupFilterMessage.SetOpen({ open: false }),
        Picked: ({ value: next }) => {
          const picked = Array.isArray(next) ? (next[0] ?? null) : next;

          return GroupFilterMessage.Picked({ value: picked });
        },
        Settled: () => undefined,
      },
      view: (select) =>
        h.div.style({ display: "contents" }).children(
          select
            .trigger(h.button.attr("data-slot", "select-trigger").attr("aria-label", label).class("w-auto min-w-36"))
            .children(select.value(h.span.attr("data-slot", "select-value"))),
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
                  select.popup(h.div.attr("data-slot", "select-content")).children(
                    ...options.map((option) =>
                      select.item({ element: h.div.attr("data-slot", "select-item"), value: option.value }).children(
                        select.itemText(h.div).children(option.label),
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

const ValidationFilterMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
  Picked: { value: Schema.NullOr(Schema.String) },
});

export const ValidationFilterEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.NullOr(ValidationStatus) },
});

export const ValidationFilter = Html.component({
  name: "ValidationFilter",
  props: Schema.Struct({
    options: trustedJson<ReadonlyArray<ValidationFilterOption>>(),
    value: trustedJson<ValidationStatus | typeof ALL>(),
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: ValidationFilterMessage,
  events: ValidationFilterEvents,
}).make({
  init: () => ({ open: false }),
  update: {
    SetOpen: ($, { open }) => $.evolve({ open }),
    Picked: ($, { value }) => {
      const picked = $.props.options.find((option) => option.value === value)?.value;
      const next = picked === undefined || picked === ALL ? null : picked;

      return $.evolve({ open: false }).emit(ValidationFilterEvents.Changed({ value: next }));
    },
  },
  view: (h, model) => {
    const { options, value } = h.props;
    const selectItems = options.map((option) => ({ value: option.value, label: option.label }));

    return Select(h, {
      key: "validation-filter-select",
      props: {
        open: model.open,
        sideOffset: 6,
        items: selectItems,
        value,
      },
      onEmit: {
        RequestedOpen: () => ValidationFilterMessage.SetOpen({ open: true }),
        RequestedClose: () => ValidationFilterMessage.SetOpen({ open: false }),
        Picked: ({ value: next }) => {
          const picked = Array.isArray(next) ? (next[0] ?? null) : next;

          return ValidationFilterMessage.Picked({ value: picked });
        },
        Settled: () => undefined,
      },
      view: (select) =>
        h.div.style({ display: "contents" }).children(
          select
            .trigger(h.button.attr("data-slot", "select-trigger").attr("aria-label", "Checks").class("w-auto min-w-36"))
            .children(select.value(h.span.attr("data-slot", "select-value"))),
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
                  select.popup(h.div.attr("data-slot", "select-content")).children(
                    ...options.map((option) =>
                      select.item({ element: h.div.attr("data-slot", "select-item"), value: option.value }).children(
                        select
                          .itemText(h.div.class("flex-1"))
                          .children(
                            h.span
                              .class("flex w-full items-baseline justify-between gap-6")
                              .children(
                                option.label,
                                h.span
                                  .class("ms-1 font-mono text-xs text-muted-foreground tabular-nums")
                                  .children(Counter(h, option.count)),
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
