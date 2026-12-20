import type * as Html from "effect/ui/html/Html";
import type { SessionUser } from "@/api/session.ts";
import { BreakableEmail } from "@/components/BreakableEmail.ts";
import { GoogleMark } from "@/components/GoogleMark.ts";
import { LegalAgreementNotice } from "@/components/LegalAgreementText.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";

export const Welcome = <M>(
  h: Html.H<M>,
  opts: {
    readonly session: SessionUser | null;
    readonly onStart: M;
    readonly onGoogle: M;
    readonly onSignOut: M;
  },
) => {
  const { session, onStart, onGoogle, onSignOut } = opts;

  return h.section.class("grain-card flex flex-col gap-3 rounded-3xl p-5 [corner-shape:squircle]").children(
    session
      ? [
          UiButton(h, {
            variant: "solid",
            class: "h-12 w-full text-base",
            onClick: onStart,
            children: m.live_continue(),
          }),
          h.div.class("flex flex-col items-center").children(
            h.p
              .class("text-center text-sm text-muted-foreground wrap-break-word")
              .children(
                `${m.live_signed_in_as()} `,
                h.span
                  .class("inline-block max-w-full font-medium text-balance text-foreground")
                  .children(BreakableEmail(h, session.email)),
              ),
            UiButton(h, {
              variant: "ghost",
              class:
                "h-8 px-2 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground pointer-coarse:h-11",
              onClick: onSignOut,
              children: m.live_switch_account(),
            }),
          ),
        ]
      : [
          UiButton(h, {
            variant: "solid",
            class: "h-12 w-full text-base",
            onClick: onStart,
            children: m.live_guest(),
          }),
          UiButton(h, {
            class: "h-12 w-full gap-2.5 text-base [--button-bg:var(--ui-card)]",
            onClick: onGoogle,
            children: [GoogleMark(h), m.live_google()],
          }),
          LegalAgreementNotice(h, { class: "pt-0.5" }),
        ],
  );
};
