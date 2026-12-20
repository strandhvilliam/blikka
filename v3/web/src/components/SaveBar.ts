import type * as Html from "effect/ui/html/Html";
import { FormError } from "./FormError.ts";
import { UiButton } from "./ui/kit.ts";

export type SaveBarOptions<M> = {
  readonly open: boolean;
  readonly canSave: boolean;
  readonly pending?: boolean | undefined;
  readonly error?: string | null | undefined;
  readonly label?: string | undefined;
  readonly discardLabel?: string | undefined;
  readonly saveLabel?: string | undefined;
  readonly onDiscard: M;
  readonly onSave?: M | undefined;
};

export const SaveBar = <M>(h: Html.H<M>, opts: SaveBarOptions<M>) => {
  const label = opts.label ?? "Unsaved changes";
  const pending = opts.pending ?? false;

  const bar = opts.open ? h.div.attr("data-open", "") : h.div.attr("aria-hidden", "true").attr("inert", "");

  return h.div.class("pointer-events-none sticky bottom-5 z-20 -mt-8 h-0 overflow-visible").children(
    bar
      .attr("data-slot", "save-bar")
      .attr("role", "region")
      .attr("aria-label", label)
      .class(
        "absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-xl flex-wrap items-center justify-between gap-3 rounded-2xl bg-card/95 px-4 py-3 shadow-(--grain-panel-shadow) backdrop-blur-md",
      )
      .children(
        opts.error
          ? FormError(h, opts.error, "min-w-0 flex-1")
          : h.p
              .class("flex items-center gap-2 text-sm font-medium")
              .children(h.span.attr("aria-hidden", "true").class("size-2 shrink-0 rounded-full bg-golden-hour"), label),
        h.div.class("flex shrink-0 items-center gap-2").children(
          UiButton(h, {
            variant: "ghost",
            disabled: pending,
            onClick: opts.onDiscard,
            children: opts.discardLabel ?? "Discard",
          }),
          opts.onSave !== undefined
            ? UiButton(h, {
                variant: "solid",
                disabled: pending || !opts.canSave,
                pending,
                onClick: opts.onSave,
                children: opts.saveLabel ?? "Save changes",
              })
            : UiButton(h, {
                type: "submit",
                variant: "solid",
                disabled: pending || !opts.canSave,
                pending,
                children: opts.saveLabel ?? "Save changes",
              }),
        ),
      ),
  );
};
