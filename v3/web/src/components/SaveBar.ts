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

  return h.div.class("pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4 md:start-64").children(
    bar
      .attr("data-slot", "save-bar")
      .attr("role", "region")
      .attr("aria-label", label)
      .class(
        "flex w-fit max-w-full flex-wrap items-center gap-3 rounded-full bg-card/95 py-2 ps-4 pe-2.5 shadow-(--grain-panel-shadow) backdrop-blur-md",
      )
      .children(
        opts.error
          ? FormError(h, opts.error, "text-xs")
          : h.span
              .class("flex items-center gap-2 text-xs font-medium")
              .children(h.span.attr("aria-hidden", "true").class("size-2 shrink-0 rounded-full bg-golden-hour"), label),
        h.div.class("flex shrink-0 items-center gap-1.5").children(
          UiButton(h, {
            variant: "ghost",
            class: "h-7 px-2.5 text-xs",
            disabled: pending,
            onClick: opts.onDiscard,
            children: opts.discardLabel ?? "Discard",
          }),
          opts.onSave !== undefined
            ? UiButton(h, {
                variant: "solid",
                class: "h-8 px-3.5 text-xs",
                disabled: pending || !opts.canSave,
                pending,
                onClick: opts.onSave,
                children: opts.saveLabel ?? "Save changes",
              })
            : UiButton(h, {
                type: "submit",
                variant: "solid",
                class: "h-8 px-3.5 text-xs",
                disabled: pending || !opts.canSave,
                pending,
                children: opts.saveLabel ?? "Save changes",
              }),
        ),
      ),
  );
};
