import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";
import { IconSearch } from "./icons.ts";
import { UiInput } from "./ui/kit.ts";

export const SearchField = <M>(
  h: Html.H<M>,
  opts: {
    readonly id?: string | undefined;
    readonly ref?: Renderer.Ref<HTMLInputElement> | undefined;
    readonly label: string;
    readonly value: string;
    readonly shortcut?: string | undefined;
    readonly class?: string | undefined;
    readonly onChange: (value: string) => M;
  },
) =>
  h.div.class(`relative min-w-0 ${opts.class ?? ""}`).children(
    IconSearch(h, {
      class: "pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground",
    }),
    UiInput(h, {
      id: opts.id,
      ref: opts.ref,
      type: "search",
      class: "peer ps-8",
      "aria-label": opts.label,
      placeholder: opts.label,
      value: opts.value,
      onInput: opts.onChange,
    }),
    opts.shortcut
      ? h.kbd
          .attr("aria-hidden", "true")
          .class(
            "pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 rounded-[5px] border border-border px-1.5 font-mono text-[0.6875rem] leading-4 text-muted-foreground peer-focus:hidden peer-[:not(:placeholder-shown)]:hidden max-sm:hidden",
          )
          .children(opts.shortcut)
      : null,
  );
