import type * as Html from "effect/ui/html/Html";
import { Menu } from "effect/ui/kit";
import { IconDots } from "./icons.ts";

export type ActionMenuItem = {
  readonly value: string;
  readonly label: string;
  readonly destructive?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly blockedReason?: string | null | undefined;
};

export const ActionsMenuView = <M>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly open: boolean;
    readonly label: string;
    readonly items: ReadonlyArray<ActionMenuItem>;
    readonly onOpenChange: (open: boolean) => M;
    readonly onPick: (value: string) => M;
  },
) =>
  Menu(h, {
    key: opts.key,
    props: {
      open: opts.open,
      align: "end",
      sideOffset: 8,
      items: opts.items.map((item) => ({
        value: item.value,
        label: item.label,
        disabled: Boolean(item.disabled || item.blockedReason),
      })),
    },
    onEmit: {
      RequestedOpen: () => opts.onOpenChange(true),
      RequestedClose: () => opts.onOpenChange(false),
      Picked: ({ value }) => opts.onPick(value),
      Settled: () => undefined,
      Highlighted: () => undefined,
      RequestedQuery: () => undefined,
    },
    view: (menu) =>
      h.div.style({ display: "contents" }).children(
        menu
          .trigger({
            element: h.button
              .attr("data-slot", "menu-trigger")
              .attr("data-variant", "ghost")
              .attr("aria-label", opts.label)
              .class("size-8 shrink-0 p-0 text-muted-foreground hover:text-foreground"),
          })
          .children(IconDots(h)),
        menu
          .positioner(
            h.div.style({ margin: "0", border: "0", padding: "0", background: "transparent", overflow: "visible" }),
          )
          ?.children(
            menu.popup(h.div.attr("data-slot", "menu-content").class("min-w-44")).children(
              ...opts.items.map((item) => {
                let itemEl = h.div.attr("data-slot", "menu-item");

                if (item.destructive) {
                  itemEl = itemEl.attr("data-destructive", "");
                }

                if (item.blockedReason) {
                  itemEl = itemEl.attr("data-layout", "rich");
                }

                return menu
                  .item({ element: itemEl, value: item.value })
                  .children(
                    item.blockedReason
                      ? h.span
                          .class("flex flex-col gap-0.5")
                          .children(
                            h.span.class("leading-snug").children(item.label),
                            h.span
                              .class("text-xs leading-snug font-normal text-muted-foreground")
                              .children(item.blockedReason),
                          )
                      : item.label,
                  );
              }),
            ),
          ),
      ),
  });
