import type * as Html from "effect/ui/html/Html";
import { IconArrowRight, IconPlus, type IconRenderer } from "@/components/icons.ts";
import { toChildren, type UiChild } from "@/components/ui/types.ts";
import { pane } from "../OverviewShared.ts";

export type StatsViewMode = "summary" | "pace";

export const formatInteger = (value: number) => value.toLocaleString();

export const roundBadgeClass: Readonly<Record<"Open" | "Draft" | "Closed", string>> = {
  Closed: "bg-leaf/15 text-leaf",
  Open: "bg-blue-hour/15 text-blue-hour",
  Draft: "bg-muted text-muted-foreground",
};

export const Island = <M>(
  h: Html.H<M>,
  opts: {
    readonly id: string;
    readonly title: UiChild<M>;
    readonly badge?: UiChild<M> | undefined;
    readonly action?: UiChild<M> | undefined;
    readonly children: UiChild<M>;
  },
) =>
  h.section
    .attr("data-pane", opts.id)
    .class(`${pane} flex min-w-0 flex-col p-5 sm:p-6`)
    .children(
      h.div
        .class("flex min-h-7 items-center justify-between gap-3")
        .children(
          h.div
            .class("flex min-w-0 items-center gap-2")
            .children(
              h.h2
                .class("truncate text-[13.5px] font-medium tracking-[-0.01em] text-muted-foreground")
                .children(...toChildren(opts.title)),
              opts.badge ?? null,
            ),
          opts.action ?? null,
        ),
      h.div.class("mt-5 flex min-w-0 flex-1 flex-col").children(...toChildren(opts.children)),
    );

export const IslandLink = <M>(
  h: Html.H<M>,
  opts: {
    readonly href: string;
    readonly label: string;
    readonly class?: string | undefined;
  },
) =>
  h.a
    .attr("data-slot", "island-link")
    .attr("href", opts.href)
    .class(`inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground no-underline ${opts.class ?? ""}`)
    .children(opts.label, IconArrowRight(h, { "aria-hidden": true, size: 12 }));

export const IslandEmptyAdd = <M>(
  h: Html.H<M>,
  opts: {
    readonly label: string;
    readonly hint: string;
    readonly canWrite: boolean;
    readonly icon?: IconRenderer | undefined;
    readonly href?: string | undefined;
    readonly onClick?: M | undefined;
  },
) => {
  const icon = opts.icon ?? IconPlus;

  const inner = [
    h.span
      .attr("data-slot", "island-plus")
      .attr("aria-hidden", "true")
      .class("grid size-11 place-items-center rounded-full")
      .children(icon(h, { size: 20, stroke: 1.75 })),
    h.span.class("text-[13px] font-medium tracking-[-0.01em] text-foreground").children(opts.label),
    h.span.class("max-w-[28ch] text-xs leading-relaxed text-muted-foreground").children(opts.hint),
  ];

  const baseClass =
    "flex min-h-[10.5rem] w-full flex-1 flex-col items-center justify-center gap-2 rounded-xl px-4 py-6 text-center no-underline";

  if (!opts.canWrite) {
    return h.div
      .class(`${baseClass} border border-dashed border-foreground/12 bg-muted/25`)
      .children(
        h.span.class("text-[13px] font-medium text-muted-foreground").children(opts.label),
        h.span.class("max-w-[28ch] text-xs leading-relaxed text-muted-foreground/80").children(opts.hint),
      );
  }

  if (opts.href !== undefined) {
    return h.a
      .attr("data-slot", "island-empty")
      .attr("href", opts.href)
      .class(`${baseClass} cursor-pointer`)
      .children(...inner);
  }

  let button = h.button.attr("type", "button").attr("data-slot", "island-empty").class(`${baseClass} cursor-pointer`);

  if (opts.onClick !== undefined) {
    button = button.on("click", opts.onClick);
  }

  return button.children(...inner);
};

export const StatsTile = <M>(
  h: Html.H<M>,
  opts: {
    readonly href: string;
    readonly label: string;
    readonly value: UiChild<M>;
    readonly sub: string;
    readonly meta?: string | undefined;
  },
) =>
  h.a
    .attr("data-slot", "island-tile")
    .attr("href", opts.href)
    .class("flex min-w-0 flex-col gap-2.5 rounded-xl bg-muted/55 px-4 py-4 text-start no-underline")
    .children(
      h.span.class("text-xs font-medium text-muted-foreground").children(opts.label),
      h.span
        .class("font-mono text-[1.75rem] leading-none font-semibold tracking-[-0.04em] text-foreground tabular-nums")
        .children(...toChildren(opts.value)),
      h.div
        .class(
          "flex min-w-0 items-baseline justify-between gap-2 font-mono text-[11px] text-muted-foreground tabular-nums",
        )
        .children(
          h.span.class("truncate").children(opts.sub),
          opts.meta ? h.span.class("shrink-0").children(opts.meta) : null,
        ),
    );
