import type * as Html from "effect/ui/html/Html";
import { MAX_REFERENCE } from "@/lib/reference.ts";
import { UiInput } from "./ui/kit.ts";

export const ReferenceInput = <M>(
  h: Html.H<M>,
  opts: {
    readonly id?: string | undefined;
    readonly prefix: string | null;
    readonly value: string;
    readonly autoFocus?: boolean | undefined;
    readonly required?: boolean | undefined;
    readonly large?: boolean | undefined;
    readonly placeholder?: string | undefined;
    readonly "aria-labelledby"?: string | undefined;
    readonly onChange: (value: string) => M;
  },
) => {
  const maxLen = String(MAX_REFERENCE).length;
  const large = Boolean(opts.large);

  return h.div
    .attr("data-slot", "input-group")
    .class(`relative font-mono ${large ? "text-2xl" : ""}`)
    .children(
      opts.prefix
        ? h.span
            .class(
              `pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-foreground ${large ? "start-4" : "start-2.5"}`,
            )
            .children(`${opts.prefix}-`)
        : null,
      UiInput(h, {
        id: opts.id,
        autofocus: opts.autoFocus,
        autocomplete: "off",
        inputmode: "numeric",
        required: opts.required ?? true,
        placeholder: opts.placeholder,
        maxLength: maxLen,
        "aria-labelledby": opts["aria-labelledby"],
        class: `${large ? "h-16 rounded-xl px-4 text-2xl tracking-tight placeholder:text-muted-foreground/40" : ""}`,
        value: opts.value,
        onInput: (next) => opts.onChange(next.replace(/\D/g, "").slice(0, maxLen)),
      }).style(
        opts.prefix
          ? { paddingInlineStart: `calc(${opts.prefix.length + 1}ch + ${large ? "1.25rem" : "0.875rem"})` }
          : {},
      ),
    );
};
