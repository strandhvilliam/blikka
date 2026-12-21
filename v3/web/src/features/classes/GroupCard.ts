import type * as Html from "effect/ui/html/Html";
import { IconPencil, IconPlus, IconTrash } from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import type { UiChild } from "@/components/ui/types.ts";

const hoverCardShadow =
  "pointer-fine:hover:shadow-[0_0_0_1px_light-dark(rgb(0_0_0/0.11),rgb(255_255_255/0.12)),0_2px_6px_light-dark(rgb(0_0_0/0.05),rgb(0_0_0/0.38)),0_10px_22px_-12px_light-dark(rgb(0_0_0/0.08),rgb(0_0_0/0.55))]";

const CardActions = <M>(
  h: Html.H<M>,
  opts: {
    readonly name: string;
    readonly deleteBlocked?: boolean | undefined;
    readonly onEdit: M;
    readonly onDelete: M;
  },
) =>
  h.div
    .class(
      "relative z-10 flex items-center gap-0.5 transition-opacity duration-140 pointer-fine:opacity-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100",
    )
    .children(
      h.button
        .attr("type", "button")
        .attr("aria-label", `Edit ${opts.name}`)
        .attr("title", `Edit ${opts.name}`)
        .class(
          "relative inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-[background-color,color,transform] duration-140 ease-(--ease-snappy) before:absolute before:-inset-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border) pointer-fine:hover:bg-foreground/[0.06] pointer-fine:hover:text-foreground motion-safe:active:scale-94",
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
              ? "relative inline-flex size-7 cursor-not-allowed items-center justify-center rounded-lg text-muted-foreground/35 before:absolute before:-inset-1.5"
              : "relative inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-[background-color,color,transform] duration-140 ease-(--ease-snappy) before:absolute before:-inset-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border) pointer-fine:hover:bg-burn/10 pointer-fine:hover:text-burn motion-safe:active:scale-94",
          );

        return (opts.deleteBlocked ? del : del.on("click", opts.onDelete)).children(
          IconTrash(h, { class: "size-3.5", stroke: 1.8 }),
        );
      })(),
    );

export const GroupSection = <M, R = never>(
  h: Html.H<M>,
  opts: {
    readonly title: string;
    readonly description: string;
    readonly action?: { readonly label: string; readonly onClick: M } | undefined;
    readonly children: UiChild<M, R>;
  },
) =>
  h.section.class("flex flex-col gap-3.5").children(
    h.div.class("flex flex-wrap items-end justify-between gap-3").children(
      h.div
        .class("flex flex-col gap-0.5")
        .children(
          h.h2.class("text-sm font-semibold tracking-[-0.012em]").children(opts.title),
          h.p.class("text-[13px] text-muted-foreground").children(opts.description),
        ),
      opts.action
        ? UiButton(h, {
            class: "h-8 shrink-0 ps-2.5 pe-3 text-[13px]",
            onClick: opts.action.onClick,
            children: [IconPlus(h, { "aria-hidden": true, size: 14, stroke: 2 }), opts.action.label],
          })
        : null,
    ),
    opts.children,
  );

export const ClassTicketCard = <M>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly name: string;
    readonly description?: string | undefined;
    readonly topicCount: number;
    readonly rangeNumbers: string;
    readonly rangeNames: string;
    readonly rangeTitle: string;
    readonly participantsLabel: string;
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
        ? `group relative flex flex-col justify-between gap-5 rounded-2xl bg-card px-5 pt-5 pb-4 shadow-(--pane-shadow) transition-[transform,box-shadow] duration-160 ease-(--ease-snappy) [corner-shape:squircle] ${hoverCardShadow} motion-safe:has-[>[data-card-hit]:active]:scale-[0.988]`
        : "relative flex flex-col justify-between gap-5 rounded-2xl bg-card px-5 pt-5 pb-4 shadow-(--pane-shadow) [corner-shape:squircle]",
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
      h.div.class("flex items-start justify-between gap-3.5").children(
        h.div
          .class("min-w-0 flex-1")
          .children(
            h.h3
              .class("text-base leading-snug font-semibold tracking-[-0.018em] text-balance wrap-anywhere")
              .children(opts.name),
            opts.description
              ? h.p
                  .class("mt-1 text-[13px] leading-relaxed text-muted-foreground wrap-anywhere")
                  .children(opts.description)
              : null,
          ),
        h.div.class("flex shrink-0 items-center gap-1.5").children(
          opts.canWrite
            ? CardActions(h, {
                name: opts.name,
                deleteBlocked: opts.deleteBlocked,
                onEdit: opts.onEdit,
                onDelete: opts.onDelete,
              })
            : null,
          h.span
            .attr("aria-label", `${opts.topicCount} ${opts.topicCount === 1 ? "topic" : "topics"}`)
            .class(
              "font-mono text-[22px] leading-none font-medium tracking-[-0.04em] text-foreground/22 tabular-nums select-none",
            )
            .children(String(opts.topicCount)),
        ),
      ),
      h.div
        .class(
          "flex items-center justify-between gap-3 border-t border-dashed border-foreground/12 pt-3 text-xs text-muted-foreground tabular-nums",
        )
        .children(
          h.span
            .attr("title", opts.rangeTitle)
            .class("min-w-0 truncate")
            .children(
              h.span.class("me-1.5 font-mono text-[11px] text-foreground").children(opts.rangeNumbers),
              opts.rangeNames,
            ),
          h.span.class("shrink-0").children(opts.participantsLabel),
        ),
    );

export const DivisionTokenCard = <M>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly name: string;
    readonly icon: UiChild<M>;
    readonly participantsLabel: string;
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
        ? `group relative flex items-center gap-3 rounded-[14px] bg-card px-3.5 py-3 shadow-(--pane-shadow) transition-[transform,box-shadow] duration-160 ease-(--ease-snappy) [corner-shape:squircle] ${hoverCardShadow} motion-safe:has-[>[data-card-hit]:active]:scale-[0.985]`
        : "relative flex items-center gap-3 rounded-[14px] bg-card px-3.5 py-3 shadow-(--pane-shadow) [corner-shape:squircle]",
    )
    .children(
      opts.canWrite
        ? h.button
            .attr("type", "button")
            .attr("data-card-hit", "")
            .attr("aria-label", `Edit ${opts.name}`)
            .class(
              "absolute inset-0 z-0 cursor-pointer rounded-[14px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border)",
            )
            .on("click", opts.onEdit)
        : null,
      h.span
        .attr("aria-hidden", "true")
        .class("flex size-8.5 shrink-0 items-center justify-center rounded-[10px] bg-muted text-foreground")
        .children(opts.icon),
      h.span.class("min-w-0 flex-1 truncate text-sm font-medium tracking-[-0.012em]").children(opts.name),
      opts.canWrite
        ? CardActions(h, {
            name: opts.name,
            deleteBlocked: opts.deleteBlocked,
            onEdit: opts.onEdit,
            onDelete: opts.onDelete,
          })
        : null,
      h.span.class("shrink-0 text-xs text-muted-foreground tabular-nums").children(opts.participantsLabel),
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
      "flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-dashed border-foreground/16 px-5 py-4.5",
    )
    .children(
      h.p.class("max-w-xl text-[13px] leading-relaxed text-muted-foreground").children(opts.message),
      opts.action
        ? UiButton(h, {
            class: "h-8 shrink-0 ps-2.5 pe-3 text-[13px]",
            onClick: opts.action.onClick,
            children: [IconPlus(h, { "aria-hidden": true, size: 14, stroke: 2 }), opts.action.label],
          })
        : null,
    );
