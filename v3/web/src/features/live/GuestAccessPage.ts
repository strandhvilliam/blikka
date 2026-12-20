import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import { isApiError, trustedJson } from "@/api/client.ts";
import { RedeemGuestLink } from "@/api/live.ts";
import { type SessionUser, SignOutCommand } from "@/api/session.ts";
import { UiButton, UiLinkButton } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";

const TriggerRedeemMount = Mount.makeStream("live/RedeemGuestOnMount", { args: { token: Schema.String } }, () =>
  Stream.make(true),
);

const GuestAccessMessage = UiSchema.TaggedEnum({
  RedeemRequested: {},
  RedeemSucceeded: { slug: Schema.String },
  RedeemFailed: { status: Schema.Literals(["invalid", "error"]) },
  ClickedRetry: {},
  ClickedSignOut: {},
  ResetForProps: {},
});

const GuestAccessModelSchema = Schema.Struct({
  status: Schema.Literals(["idle", "opening", "invalid", "error"]),
});

export const GuestAccessPage = Html.component({
  name: "GuestAccessPage",
  props: Schema.Struct({
    slug: Schema.String,
    token: Schema.String,
    session: trustedJson<SessionUser | null>(),
  }),
  model: GuestAccessModelSchema,
  message: GuestAccessMessage,
}).make({
  init: () => ({ status: "idle" as const }),
  head: () => [Head.title("Blikka")],
  onPropsChange: (next, previous) =>
    next.token !== previous.token || next.slug !== previous.slug ? GuestAccessMessage.ResetForProps() : undefined,
  update: {
    ResetForProps: ($) => $.set({ status: "idle" }),
    RedeemRequested: ($) => {
      if ($.props.session !== null || $.model.status === "opening") {
        return $.model;
      }

      return $.evolve({ status: "opening" }).run(
        RedeemGuestLink.make({ token: $.props.token }).pipe(
          Command.match({
            onSuccess: ({ competition_slug }) => GuestAccessMessage.RedeemSucceeded({ slug: competition_slug }),
            onFailure: (error) =>
              GuestAccessMessage.RedeemFailed({
                status: isApiError(error, "InvalidGuestLink") ? "invalid" : "error",
              }),
          }),
        ),
      );
    },
    RedeemSucceeded: ($, { slug }) => $.run(AppNavigation.EventLive.replace({ params: { slug } }).pipe(Command.asNoop)),
    RedeemFailed: ($, { status }) => $.evolve({ status }),
    ClickedRetry: ($) =>
      $.evolve({ status: "opening" }).run(
        RedeemGuestLink.make({ token: $.props.token }).pipe(
          Command.match({
            onSuccess: ({ competition_slug }) => GuestAccessMessage.RedeemSucceeded({ slug: competition_slug }),
            onFailure: (error) =>
              GuestAccessMessage.RedeemFailed({
                status: isApiError(error, "InvalidGuestLink") ? "invalid" : "error",
              }),
          }),
        ),
      ),
    ClickedSignOut: ($) => $.evolve({ status: "idle" }).run(SignOutCommand.make({}).pipe(Command.asNoop)),
  },
  view: (h, model) => {
    const { slug, token, session } = h.props;
    const eventHref = AppRoute.EventWelcome.href({ params: { slug }, search: {} });
    const portalHref = AppRoute.PortalIndex.href({ search: {} });
    const signingOut = h.isRunning(SignOutCommand);

    const card =
      session !== null
        ? h.section
            .class("grain-card flex w-full flex-col gap-4 rounded-3xl p-6 text-center [corner-shape:squircle]")
            .children(
              h.div
                .class("flex flex-col gap-1.5")
                .children(
                  h.h1
                    .class("text-xl font-semibold tracking-[-0.02em] text-balance text-foreground")
                    .children(m.live_guest_signed_in_title()),
                  h.p
                    .class("text-sm text-balance text-muted-foreground wrap-break-word")
                    .children(m.live_guest_signed_in_body({ email: session.email })),
                ),
              h.div.class("flex flex-col gap-2.5").children(
                UiButton(h, {
                  variant: "solid",
                  class: "h-12 w-full text-base",
                  pending: signingOut,
                  disabled: signingOut,
                  onClick: GuestAccessMessage.ClickedSignOut(),
                  children: m.live_guest_sign_out(),
                }),
                UiLinkButton(h, {
                  href: eventHref,
                  class: "h-12 w-full text-base no-underline [--button-bg:var(--ui-card)]",
                  children: m.live_guest_open_event(),
                }),
              ),
            )
        : model.status === "invalid" || model.status === "error"
          ? h.section
              .attr("role", "alert")
              .class("grain-card flex w-full flex-col gap-4 rounded-3xl p-6 text-center [corner-shape:squircle]")
              .children(
                h.div
                  .class("flex flex-col gap-1.5")
                  .children(
                    h.h1
                      .class("text-xl font-semibold tracking-[-0.02em] text-balance text-foreground")
                      .children(model.status === "invalid" ? m.live_guest_invalid_title() : m.live_guest_error_title()),
                    h.p
                      .class("text-sm text-balance text-muted-foreground")
                      .children(model.status === "invalid" ? m.live_guest_invalid_body() : m.live_guest_error_body()),
                  ),
                h.div.class("flex flex-col gap-2.5").children(
                  model.status === "error"
                    ? UiButton(h, {
                        variant: "solid",
                        class: "h-12 w-full text-base",
                        onClick: GuestAccessMessage.ClickedRetry(),
                        children: m.live_try_again(),
                      })
                    : null,
                  UiLinkButton(h, {
                    variant: model.status === "invalid" ? "solid" : undefined,
                    href: eventHref,
                    class: "h-12 w-full text-base no-underline",
                    children: m.live_guest_open_event(),
                  }),
                  UiLinkButton(h, {
                    href: portalHref,
                    class: "h-12 w-full text-base no-underline [--button-bg:var(--ui-card)]",
                    children: m.live_guest_open_portal(),
                  }),
                ),
              )
          : h.section
              .class(
                "grain-card flex w-full flex-col items-center gap-3 rounded-3xl p-6 text-center [corner-shape:squircle]",
              )
              .onMount(TriggerRedeemMount({ token }).pipe(Mount.map(() => GuestAccessMessage.RedeemRequested())))
              .children(
                h.span
                  .attr("aria-hidden", "true")
                  .class("size-5 animate-spin rounded-full border-2 border-foreground/20 border-t-foreground"),
                h.p.class("text-sm text-muted-foreground").children(m.live_guest_opening()),
              );

    return h.main
      .class(
        "mx-auto flex min-h-svh w-full max-w-md items-center justify-center px-4 py-[calc(1.5rem+env(safe-area-inset-top,0px))] pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]",
      )
      .children(card);
  },
});
