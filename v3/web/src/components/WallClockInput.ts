import type * as Html from "effect/ui/html/Html";
import { UiInput } from "./ui/kit.ts";

const splitValue = (value: string) => ({
  date: value.slice(0, 10),
  time: value.length >= 16 ? value.slice(11, 16) : "",
});

export const WallClockInput = <M>(
  h: Html.H<M>,
  opts: {
    readonly idPrefix?: string | undefined;
    readonly label: string;
    readonly of?: string | undefined;
    readonly value: string;
    readonly disabled?: boolean | undefined;
    readonly onChange: (value: string) => M;
  },
) => {
  const { date, time } = splitValue(opts.value);
  const name = opts.of ? `${opts.of} ${opts.label.toLowerCase()}` : opts.label;

  return h.fieldset
    .attr("data-slot", "fieldset")
    .class("flex flex-col gap-1.5")
    .children(
      h.legend.attr("data-slot", "field-legend").class("text-sm font-medium").children(opts.label),
      h.div.class("flex gap-2").children(
        UiInput(h, {
          id: opts.idPrefix ? `${opts.idPrefix}-date` : undefined,
          type: "date",
          "aria-label": `${name}, date`,
          class: "min-w-0 flex-1 text-sm tabular-nums [&::-webkit-calendar-picker-indicator]:opacity-50",
          disabled: opts.disabled,
          value: date,
          onInput: (nextDate) => {
            const nextTime = time || (nextDate ? "10:00" : "");

            return opts.onChange(nextDate && nextTime ? `${nextDate}T${nextTime}` : "");
          },
        }),
        UiInput(h, {
          id: opts.idPrefix ? `${opts.idPrefix}-time` : undefined,
          type: "time",
          "aria-label": `${name}, time`,
          class: "w-20 shrink-0 text-center text-sm tabular-nums [&::-webkit-calendar-picker-indicator]:hidden",
          disabled: opts.disabled,
          required: date !== "",
          value: time,
          onInput: (nextTime) => opts.onChange(date && nextTime ? `${date}T${nextTime}` : ""),
        }),
      ),
    );
};
