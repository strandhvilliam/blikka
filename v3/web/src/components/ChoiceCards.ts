import type { UiChild } from "./ui/types.ts";
import type * as Html from "effect/ui/html/Html";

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

  return h.div
    .attr("role", "radiogroup")
    .attr("aria-labelledby", opts.labelledBy)
    .class(`grid gap-3 ${columns}`)
    .children(
      ...opts.options.map((option) => {
        const checked = opts.value === option.value;
        const labelId = `${opts.idPrefix}-${option.value}`;
        const descId = `${labelId}-description`;

        let radio = h.button
          .attr("type", "button")
          .attr("role", "radio")
          .attr("aria-checked", checked ? "true" : "false")
          .attr("aria-labelledby", labelId)
          .attr("data-slot", "radio");

        if (option.description) {
          radio = radio.attr("aria-describedby", descId);
        }

        if (checked) {
          radio = radio.attr("data-checked", "");
        } else {
          radio = radio.attr("data-unchecked", "");
        }

        if (opts.disabled) {
          radio = radio.disabled(true).attr("data-disabled", "");
        } else {
          radio = radio.on("click", opts.onChange(option.value));
        }

        let card = h.label.key(option.value).attr("data-slot", "choice-card");

        if (!opts.disabled) {
          card = card.on("click", opts.onChange(option.value));
        }

        return card.children(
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
          radio.children(checked ? h.span.attr("data-slot", "radio-indicator") : null),
        );
      }),
    );
};
