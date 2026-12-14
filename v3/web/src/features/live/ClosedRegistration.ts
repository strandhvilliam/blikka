import type * as Html from "effect/ui/html/Html";
import { BreakableEmail } from "@/components/BreakableEmail.ts";
import { IconArrowRight } from "@/components/icons.ts";
import { UiButton, UiLinkButton } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";
import { AppRoute } from "@/routes/routes.ts";

export const ClosedRegistration = <M>(
  h: Html.H<M>,
  opts: {
    readonly slug: string;
    readonly signedInEmail: string | null;
    readonly onSignOut: M;
  },
) => {
  const { slug, signedInEmail, onSignOut } = opts;

  return h.section.class("grain-card flex flex-col gap-4 rounded-3xl p-5 [corner-shape:squircle]").children(
    signedInEmail
      ? [
          h.div.class("flex items-center justify-between gap-3 border-b border-foreground/8 pb-3").children(
            h.div
              .class("min-w-0")
              .children(
                h.p.class("text-xs text-muted-foreground").children(m.live_signed_in_as()),
                h.p.class("truncate text-sm font-medium text-foreground").children(BreakableEmail(h, signedInEmail)),
              ),
            UiButton(h, {
              variant: "outline",
              class: "h-8 shrink-0 px-3 text-xs",
              onClick: onSignOut,
              children: m.live_switch_account(),
            }),
          ),
          h.p.class("text-sm text-muted-foreground").children(m.portal_not_in_event()),
          UiLinkButton(h, {
            variant: "raised",
            href: AppRoute.PortalIndex.href({ search: {} }),
            class: "group h-12 w-full gap-2 text-base no-underline",
            children: [
              m.portal_title(),
              IconArrowRight(h, {
                size: 18,
                class:
                  "transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5",
              }),
            ],
          }),
        ]
      : [
          h.div
            .class("flex flex-col gap-1")
            .children(
              h.h2.class("text-sm font-semibold text-foreground").children(m.live_closed_already_entered()),
              h.p.class("text-sm text-muted-foreground").children(m.portal_event_sign_in_body()),
            ),
          UiLinkButton(h, {
            variant: "raised",
            href: AppRoute.PortalEvent.href({ params: { slug }, search: {} }),
            class: "group h-12 w-full gap-2 text-base no-underline",
            children: [
              m.live_portal_access(),
              IconArrowRight(h, {
                size: 18,
                class:
                  "transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5",
              }),
            ],
          }),
        ],
  );
};
