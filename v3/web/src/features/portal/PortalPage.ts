import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import { BallotsLayer, BallotsQuery } from "@/api/ballots.ts";
import { sessionCaller } from "@/api/caller.ts";
import { MyEventsQuery } from "@/api/live.ts";
import { trustedJson } from "@/api/schema.ts";
import type { SessionUser } from "@/api/session.ts";
import { EmailCodeSignIn } from "@/components/EmailCodeSignIn.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { Wordmark } from "@/components/Wordmark.ts";
import { NowShared } from "@/lib/now.ts";
import { m } from "@/paraglide/messages.js";
import { AppRoute } from "@/routes/routes.ts";
import { PortalAccountPopover, type PortalUser } from "./PortalAccountPopover.ts";
import { PortalHome } from "./PortalHomeSections.ts";

// A participant's own shelf of events and photos. Signed out, it's the way in: an emailed code or Google.
// Signing in takes over their guest registrations with the same email (ADR-0004), so they're all here.
const PortalPageInner = Html.component({
  name: "PortalPage",
  props: Schema.Struct({
    session: trustedJson<SessionUser | null>(),
    email: Schema.optional(Schema.String),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { now: NowShared },
  queries: {
    events: {
      query: MyEventsQuery,
      args: ({ props }) => (props.session ? { userId: props.session.id } : undefined),
    },
    ballots: {
      query: BallotsQuery,
      args: ({ props }) =>
        props.session ? { caller: sessionCaller(props.session.id), competitionId: undefined } : undefined,
    },
  },
}).make({
  init: () => null,
  update: () => null,
  head: () => [Head.title(`${m.portal_title()} · Blikka`)],
  view: (h) => {
    const { session, email } = h.props;
    const callbackPath = AppRoute.PortalIndex.href({});

    if (!session) {
      return PortalShell(h, {
        session: null,
        children: PortalSignIn(h, {
          initialEmail: email,
          callbackPath,
        }),
      });
    }

    const { events, ballots } = h.queries;

    if (AsyncResult.isFailure(events) || AsyncResult.isFailure(ballots)) {
      return PortalShell(h, { session, children: RouteError(h) });
    }

    if (!AsyncResult.isSuccess(events) || !AsyncResult.isSuccess(ballots)) {
      return PortalShell(h, { session, children: RoutePending(h) });
    }

    return PortalShell(h, {
      session,
      children: PortalHome(h, {
        user: session,
        events: events.value,
        ballots: ballots.value,
        now: new Date(h.reads.now),
      }),
    });
  },
});

export const PortalPage = PortalPageInner.pipe(Component.provide(BallotsLayer));

export const PortalShell = <M, C extends UiChild<M, any> = never>(
  h: Html.H<M>,
  opts: {
    readonly session?: PortalUser | null | undefined;
    readonly children: C;
  },
) =>
  h.div.class("flex min-h-svh flex-col bg-muted").children(
    h.main
      .class(
        "mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 pt-[calc(0.5rem+env(safe-area-inset-top,0px))] pb-8 sm:px-5",
      )
      .children(
        h.div.class("flex h-12 items-center justify-between gap-4").children(
          Wordmark(h),
          opts.session
            ? PortalAccountPopover(h, {
                key: "portal-account",
                props: { user: { email: opts.session.email, name: opts.session.name } },
              })
            : LanguageSelect(h, { key: "portal-language", props: {} }),
        ),
        opts.children,
      ),
  );

// Nothing is sent until they ask: a code sent on page load would go out again on every refresh or link preview,
// and five an hour is the limit.
export const PortalSignIn = <M>(
  h: Html.H<M>,
  opts: {
    readonly initialEmail?: string | undefined;
    readonly callbackPath: string;
    readonly title?: string | undefined;
    readonly body?: string | undefined;
  },
) => {
  const copy = {
    title: opts.title ?? m.portal_title(),
    body: opts.body ?? m.portal_sign_in_body(),
    google: m.live_google(),
    or: m.portal_or(),
    emailLabel: m.portal_email(),
    sendCode: m.portal_send_code(),
    checkEmail: m.portal_check_email(),
    codeSentTo: m.portal_code_sent_to(),
    codeLabel: m.portal_code(),
    verify: m.portal_verify(),
    otherEmail: m.portal_other_email(),
    agreeing: m.live_agreeing(),
    sendErrorFallback: m.portal_send_failed(),
    verifyErrorFallback: m.portal_code_failed(),
  };

  const baseProps = {
    variant: "portal" as const,
    callbackURL: opts.callbackPath,
    copy,
  };

  const signInProps = opts.initialEmail !== undefined ? { ...baseProps, initialEmail: opts.initialEmail } : baseProps;

  return h.section
    .class("grain-card my-auto flex flex-col gap-6 overflow-hidden rounded-3xl p-5 sm:p-6 [corner-shape:squircle]")
    .children(
      EmailCodeSignIn(h, {
        key: "portal-sign-in",
        props: signInProps,
        onEmit: {
          SignedIn: () => undefined,
        },
      }),
    );
};
