import type * as Html from "effect/ui/html/Html";
import { IconPencil, IconPlus, IconTrash } from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { toChildren, type UiChild, type UiChildren } from "@/components/ui/types.ts";

export const groupGridClass = "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3";

export const GroupCard = <M>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly name: string;
    readonly badge: UiChild<M>;
    readonly detail?: UiChildren<M> | undefined;
    readonly footerLeft: UiChild<M>;
    readonly footerRight?: UiChild<M> | undefined;
    readonly canWrite: boolean;
    readonly deleteBlocked?: boolean | undefined;
    readonly onEdit: M;
    readonly onDelete: M;
  },
) =>
  h.article
    .key(opts.key)
    .class(
      opts.canWrite
        ? "group relative flex flex-col justify-between gap-4.5 rounded-2xl border border-border bg-card p-4.5 shadow-(--pane-shadow) transition-[transform,border-color,box-shadow] duration-160 ease-(--ease-snappy) pointer-fine:hover:border-foreground/15 pointer-fine:hover:shadow-[0_0_0_1px_light-dark(rgb(0_0_0/0.06),rgb(255_255_255/0.09)),0_2px_6px_light-dark(rgb(0_0_0/0.05),rgb(0_0_0/0.4)),0_10px_24px_-10px_light-dark(rgb(0_0_0/0.08),rgb(0_0_0/0.55))] motion-safe:has-[>[data-card-hit]:active]:scale-[0.985]"
        : "relative flex flex-col justify-between gap-4.5 rounded-2xl border border-border bg-card p-4.5 shadow-(--pane-shadow)",
    )
    .children(
      opts.canWrite
        ? h.button
            .attr("type", "button")
            .attr("data-card-hit", "")
            .attr("aria-label", `Edit ${opts.name}`)
            .class(
              "absolute inset-0 z-0 cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border)",
            )
            .on("click", opts.onEdit)
        : null,
      h.div.class("flex flex-col gap-3.5").children(
        h.div.class("flex items-start justify-between gap-3").children(
          h.div
            .attr("aria-hidden", "true")
            .class(
              "flex size-10 shrink-0 items-center justify-center rounded-[11px] bg-muted text-foreground inset-ring-1 inset-ring-foreground/4",
            )
            .children(opts.badge),
          opts.canWrite
            ? h.div
                .class(
                  "relative z-10 flex items-center gap-0.5 transition-opacity duration-150 pointer-fine:opacity-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100",
                )
                .children(
                  h.button
                    .attr("type", "button")
                    .attr("aria-label", `Edit ${opts.name}`)
                    .attr("title", `Edit ${opts.name}`)
                    .class(
                      "inline-flex size-7.5 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-[background-color,color,transform] duration-140 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border) pointer-fine:hover:bg-muted pointer-fine:hover:text-foreground motion-safe:active:scale-94",
                    )
                    .on("click", opts.onEdit)
                    .children(IconPencil(h, { class: "size-3.5", stroke: 1.8 })),
                  (() => {
                    const del = h.button
                      .attr("type", "button")
                      .attr("aria-label", `Delete ${opts.name}`)
                      .attr("title", opts.deleteBlocked ? "Participants have registered in it" : `Delete ${opts.name}`)
                      .disabled(Boolean(opts.deleteBlocked))
                      .class(
                        opts.deleteBlocked
                          ? "inline-flex size-7.5 cursor-not-allowed items-center justify-center rounded-lg text-muted-foreground/40"
                          : "inline-flex size-7.5 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-[background-color,color,transform] duration-140 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border) pointer-fine:hover:bg-muted pointer-fine:hover:text-destructive motion-safe:active:scale-94",
                      );

                    return (opts.deleteBlocked ? del : del.on("click", opts.onDelete)).children(
                      IconTrash(h, { class: "size-3.5", stroke: 1.8 }),
                    );
                  })(),
                )
            : null,
        ),
        h.div
          .class("flex flex-col gap-1")
          .children(
            h.h3.class("text-[15px] leading-snug font-semibold tracking-[-0.015em] wrap-anywhere").children(opts.name),
            opts.detail !== undefined
              ? h.div
                  .class("flex flex-col gap-1 text-[13px] leading-relaxed text-muted-foreground wrap-anywhere")
                  .children(...toChildren(opts.detail))
              : null,
          ),
      ),
      h.div
        .class(
          "flex items-center justify-between gap-3 border-t border-border pt-3 text-xs text-muted-foreground tabular-nums",
        )
        .children(
          h.span.class("min-w-0 truncate").children(opts.footerLeft),
          opts.footerRight !== undefined ? h.span.class("shrink-0").children(opts.footerRight) : null,
        ),
    );

export const AddGroupCard = <M>(
  h: Html.H<M>,
  opts: {
    readonly label: string;
    readonly onClick: M;
  },
) =>
  h.button
    .attr("type", "button")
    .class(
      "group flex min-h-37 cursor-pointer flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-foreground/20 p-5 text-sm font-medium text-muted-foreground transition-[border-color,background-color,color,transform] duration-160 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border) pointer-fine:hover:border-foreground/35 pointer-fine:hover:bg-card pointer-fine:hover:text-foreground motion-safe:active:scale-[0.985]",
    )
    .on("click", opts.onClick)
    .children(
      h.span
        .attr("aria-hidden", "true")
        .class(
          "flex size-8.5 items-center justify-center rounded-[10px] bg-muted transition-transform duration-180 ease-(--ease-snappy) pointer-fine:group-hover:scale-106",
        )
        .children(IconPlus(h, { class: "size-4", stroke: 1.8 })),
      h.span.children(opts.label),
    );

export const EmptyGroupBanner = <M>(
  h: Html.H<M>,
  opts: {
    readonly message: string;
    readonly action?: { readonly label: string; readonly onClick: M } | undefined;
  },
) =>
  h.div
    .class(
      "flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-dashed border-foreground/20 px-5 py-4.5",
    )
    .children(
      h.p.class("max-w-xl text-sm leading-relaxed text-muted-foreground").children(opts.message),
      opts.action
        ? UiButton(h, {
            class: "shrink-0 ps-3 pe-3.5",
            onClick: opts.action.onClick,
            children: [IconPlus(h, { "aria-hidden": true }), opts.action.label],
          })
        : null,
    );
