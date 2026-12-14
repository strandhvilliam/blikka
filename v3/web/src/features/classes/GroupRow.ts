import type * as Html from "effect/ui/html/Html";
import { ActionsMenuView } from "@/components/ActionsMenu.ts";
import { toChildren, type UiChild, type UiChildren } from "@/components/ui/types.ts";

export const column = {
  topics: "hidden w-64 shrink-0 sm:block",
  participants: "w-24 shrink-0 text-end",
  menu: "flex w-8 shrink-0 justify-end",
};

export const ListHeader = <M>(
  h: Html.H<M>,
  opts: {
    readonly name: string;
    readonly topics?: boolean | undefined;
    readonly canWrite: boolean;
  },
) =>
  h.li
    .attr("aria-hidden", "true")
    .class("flex items-center gap-4 bg-page px-5 py-2 text-xs font-medium text-muted-foreground")
    .children(
      h.span.class("flex-1").children(opts.name),
      opts.topics ? h.span.class(column.topics).children("Topics") : null,
      h.span.class(column.participants).children("Participants"),
      opts.canWrite ? h.span.class(column.menu) : null,
    );

export const GroupRow = <M>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly entry: { readonly name: string; readonly participants: number };
    readonly detail?: UiChildren<M> | undefined;
    readonly columns?: UiChild<M> | undefined;
    readonly canWrite: boolean;
    readonly editLabel: string;
    readonly menuOpen: boolean;
    readonly onMenuOpenChange: (open: boolean) => M;
    readonly onEdit: M;
    readonly onDelete: M;
  },
) =>
  h.li
    .key(opts.key)
    .class("flex min-h-12 items-center gap-4 px-5 py-2.5")
    .children(
      h.div
        .class("flex min-w-0 flex-1 flex-col")
        .children(
          h.span.class("font-medium wrap-anywhere").children(opts.entry.name),
          opts.detail !== undefined
            ? h.p.class("text-sm text-muted-foreground wrap-anywhere").children(...toChildren(opts.detail))
            : null,
        ),
      opts.columns ?? null,
      h.span
        .class(`${column.participants} text-sm tabular-nums`)
        .children(
          String(opts.entry.participants),
          h.span.class("sr-only").children(` ${opts.entry.participants === 1 ? "participant" : "participants"}`),
        ),
      opts.canWrite
        ? h.div.class(column.menu).children(
            ActionsMenuView(h, {
              key: `actions-${opts.key}`,
              open: opts.menuOpen,
              label: `Actions for ${opts.entry.name}`,
              items: [
                { value: "edit", label: opts.editLabel },
                {
                  value: "delete",
                  label: "Delete",
                  destructive: true,
                  blockedReason: opts.entry.participants > 0 ? "Participants have registered in it" : null,
                },
              ],
              onOpenChange: opts.onMenuOpenChange,
              onPick: (value) => (value === "edit" ? opts.onEdit : opts.onDelete),
            }),
          )
        : null,
    );
