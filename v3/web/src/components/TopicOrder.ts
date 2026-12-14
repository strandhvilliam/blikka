import type * as Html from "effect/ui/html/Html";
import type { TopicOrder } from "@/lib/topicOrder.ts";
import { UiInput } from "./ui/kit.ts";

export { type TopicOrder, topicOrder } from "@/lib/topicOrder.ts";

const orders = [
  { value: "all", label: "All at once, in any order" },
  { value: "sequence", label: "One at a time, the next after the previous is done" },
  { value: "separately", label: "One at a time, on a schedule" },
] as const;

export const TopicOrderRadio = <M>(
  h: Html.H<M>,
  opts: {
    readonly labelledBy: string;
    readonly value: TopicOrder;
    readonly disabled?: boolean | undefined;
    readonly onChange: (order: TopicOrder) => M;
  },
) =>
  h.div
    .attr("role", "radiogroup")
    .attr("aria-labelledby", opts.labelledBy)
    .class("flex flex-col gap-3")
    .children(
      ...orders.map((order) => {
        const checked = opts.value === order.value;

        let radio = h.button
          .attr("type", "button")
          .attr("role", "radio")
          .attr("aria-checked", checked ? "true" : "false")
          .attr("data-slot", "radio");

        if (checked) {
          radio = radio.attr("data-checked", "");
        } else {
          radio = radio.attr("data-unchecked", "");
        }

        if (opts.disabled) {
          radio = radio.disabled(true).attr("data-disabled", "");
        } else {
          radio = radio.on("click", opts.onChange(order.value));
        }

        let label = h.label.key(order.value).attr("data-slot", "label").class("flex cursor-pointer items-center gap-2");

        if (!opts.disabled) {
          label = label.on("click", opts.onChange(order.value));
        }

        return label.children(
          radio.children(checked ? h.span.attr("data-slot", "radio-indicator") : null),
          order.label,
        );
      }),
    );

export const MinutesInput = <M>(
  h: Html.H<M>,
  opts: {
    readonly labelledBy?: string | undefined;
    readonly id?: string | undefined;
    readonly value: number | null;
    readonly disabled?: boolean | undefined;
    readonly placeholder?: string | undefined;
    readonly autoFocus?: boolean | undefined;
    readonly onChange: (minutes: number | null) => M;
  },
) =>
  h.div.class("w-32").children(
    UiInput(h, {
      id: opts.id,
      type: "number",
      min: 1,
      max: 1440,
      step: 1,
      "aria-labelledby": opts.labelledBy,
      placeholder: opts.placeholder ?? "No limit",
      autofocus: opts.autoFocus,
      disabled: opts.disabled,
      class: "w-full",
      value: opts.value === null ? "" : String(opts.value),
      onInput: (raw) => {
        const trimmed = raw.trim();

        if (!trimmed) {
          return opts.onChange(null);
        }

        const parsed = Number.parseInt(trimmed, 10);

        return opts.onChange(Number.isFinite(parsed) ? Math.max(1, Math.min(1440, parsed)) : null);
      },
    }),
  );
