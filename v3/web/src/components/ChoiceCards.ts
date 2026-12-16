import type * as Html from "effect/ui/html/Html";
import { RadioGroup } from "effect/ui/kit";
import type { UiChild } from "./ui/types.ts";

export type ChoiceCardOption<M, T extends string> = {
  readonly value: T;
  readonly label: string;
  readonly description?: string | undefined;
  readonly art?: UiChild<M> | undefined;
};

export const ChoiceCards = <M, T extends string>(
  h: Html.H<M>,
  opts: {
    readonly idPrefix: string;
    readonly labelledBy: string;
    readonly value: T | null;
    readonly disabled?: boolean | undefined;
    readonly options: ReadonlyArray<ChoiceCardOption<M, T>>;
    readonly onChange: (value: T) => M;
  },
) => {
  const columns = opts.options.some((option) => option.art)
    ? ""
    : opts.options.length === 3
      ? "@lg:grid-cols-3"
      : "@md:grid-cols-2";

  const items = opts.options.map((option) => ({ value: option.value }));
  const props = opts.disabled ? { value: opts.value, items, disabled: true } : { value: opts.value, items };

  return RadioGroup(h, {
    key: opts.idPrefix,
    props,
    onEmit: {
      Picked: ({ value }) => {
        const matched = opts.options.find((option) => option.value === value);

        return matched ? opts.onChange(matched.value) : undefined;
      },
    },
    view: (group) =>
      group.root(h.div.attr("aria-labelledby", opts.labelledBy).class(`grid gap-3 ${columns}`)).children(
        ...opts.options.map((option) => {
          const labelId = `${opts.idPrefix}-${option.value}`;
          const descId = `${labelId}-description`;

          let radioEl = h.button.attr("aria-labelledby", labelId).attr("data-slot", "radio");

          if (option.description) {
            radioEl = radioEl.attr("aria-describedby", descId);
          }

          return h.label
            .key(option.value)
            .attr("data-slot", "choice-card")
            .children(
              option.art
                ? h.span.attr("aria-hidden", "true").attr("data-slot", "choice-card-art").children(option.art)
                : null,
              h.span
                .class("flex flex-col gap-1 pe-6")
                .children(
                  h.span.attr("id", labelId).class("font-medium").children(option.label),
                  option.description
                    ? h.span.attr("id", descId).class("text-sm text-muted-foreground").children(option.description)
                    : null,
                ),
              group.radio({ element: radioEl, value: option.value }).children(
                group.indicator({
                  element: h.span.attr("data-slot", "radio-indicator"),
                  value: option.value,
                }),
              ),
            );
        }),
      ),
  });
};
