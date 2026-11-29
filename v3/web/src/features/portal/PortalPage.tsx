import { IconArrowRight, IconChevronRight, IconPhoto } from "@tabler/icons-react";
import { useQueryClient, useSuspenseQueries } from "@tanstack/react-query";
import { getRouteApi, Link, useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { OTPInput, OTPInputGroup, OTPInputSlot } from "@ui-sdk/react/otp-input";
import { Separator } from "@ui-sdk/react/separator";
import { authClient } from "@/api/authClient.ts";
import { ballotsQuery } from "@/api/ballots.ts";
import { sessionCaller } from "@/api/caller.ts";
import { type LiveEvent, myEventsQuery } from "@/api/live.ts";
import { sessionQuery, useSignOut } from "@/api/session.ts";
import { BreakableEmail } from "@/components/BreakableEmail.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { FormError } from "@/components/FormError.tsx";
import { GoogleMark } from "@/components/GoogleMark.tsx";
import { OTP_LENGTH, useEmailCodeSignIn } from "@/features/account/useEmailCodeSignIn.ts";
import { Wordmark } from "@/features/live/EventPage.tsx";
import { LanguageSelect } from "@/features/live/LanguageSelect.tsx";
import { clockTime } from "@/features/live/LivePage.logic.ts";
import { useNow } from "@/lib/useNow.ts";
import { windowDot, windowState } from "@/lib/window.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale, type Locale } from "@/paraglide/runtime.js";
import { eventMonthYear, openPortalBallots, type PortalBallot, splitPortalEvents } from "./PortalPage.logic.ts";

const route = getRouteApi("/portal/");

const groupedSurface = "overflow-hidden rounded-3xl bg-card [corner-shape:squircle]";

// A participant's own shelf of events and photos. Signed out, it's the way in: an emailed code or Google.
// Signing in takes over their guest registrations with the same email (ADR-0004), so they're all here.
export function PortalPage() {
  const { session } = route.useRouteContext();
  const search = route.useSearch();
  const router = useRouter();
  const callbackPath = router.buildLocation({ to: "/portal" }).href;

  return (
    <PortalShell>
      {session ? (
        <PortalHome userId={session.id} email={session.email} />
      ) : (
        <PortalSignIn initialEmail={search.email} callbackPath={callbackPath} />
      )}
    </PortalShell>
  );
}

export function PortalShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col bg-muted">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 pt-2 pb-8 sm:px-5">
        <div className="flex h-12 items-center justify-between gap-4">
          <Wordmark />
          <LanguageSelect />
        </div>
        {children}
      </main>
    </div>
  );
}

export function PortalFooter({ email }: { email: string }) {
  const signOut = useSignOut();

  return (
    <div className="mt-auto flex flex-col items-center pt-4">
      <p className="text-center text-sm text-muted-foreground wrap-break-word">
        {m.live_signed_in_as()}{" "}
        <span className="inline-block max-w-full font-medium text-balance text-foreground">
          <BreakableEmail email={email} />
        </span>
      </p>
      <Button
        data-variant="ghost"
        className="h-8 px-2 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground pointer-coarse:h-11"
        onClick={() => void signOut()}
      >
        {m.portal_sign_out()}
      </Button>
    </div>
  );
}

function PortalHome({ userId, email }: { userId: string; email: string }) {
  const [{ data: events }, { data: ballots }] = useSuspenseQueries({
    queries: [myEventsQuery(userId), ballotsQuery(sessionCaller(userId))],
  });

  const now = useNow();
  const locale = getLocale();
  const { active, past } = splitPortalEvents(events, now);
  const pendingBallots = openPortalBallots(ballots, events, now);
  const showPastHeading = active.length > 0 || pendingBallots.length > 0;

  return (
    <section className="flex flex-1 flex-col gap-6">
      <header className="mt-2 px-1">
        <h1 className="text-[1.75rem] leading-[1.15] font-semibold tracking-[-0.025em]">{m.portal_title()}</h1>
      </header>

      {events.length === 0 ? (
        <div className={groupedSurface}>
          <EmptyState icon={IconPhoto} title={m.portal_empty_title()} description={m.portal_empty_body()} />
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {pendingBallots.length > 0 && <PortalVotingSection ballots={pendingBallots} now={now} locale={locale} />}

          {active.length > 0 && (
            <ul className={`${groupedSurface} divide-y divide-foreground/[0.06]`}>
              {active.map((event) => (
                <li key={event.participant_id}>
                  <ActiveEventRow event={event} now={now} locale={locale} />
                </li>
              ))}
            </ul>
          )}

          {past.length > 0 && (
            <section className="flex flex-col gap-2">
              {showPastHeading && (
                <h2 className="px-4 text-sm font-medium text-muted-foreground">{m.portal_group_past()}</h2>
              )}
              <ul className={`${groupedSurface} divide-y divide-foreground/[0.06]`}>
                {past.map((event) => (
                  <li key={event.participant_id}>
                    <PastEventRow event={event} locale={locale} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <PortalFooter email={email} />
    </section>
  );
}

// Open participant voting sits at the top in the same flat inset surface, title first, no eyebrow.
function PortalVotingSection({
  ballots,
  now,
  locale,
}: {
  ballots: ReadonlyArray<PortalBallot>;
  now: Date;
  locale: Locale;
}) {
  const single = ballots.length === 1 ? ballots[0] : null;
  const formatClose = (iso: string, zone: string) => clockTime(iso, { zone, locale, now });

  if (single) {
    return (
      <div
        className={`${groupedSurface} flex flex-col gap-3.5 p-4 transition-[opacity,transform] duration-250 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:translate-y-1.5`}
      >
        <div className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="truncate text-base leading-snug font-semibold tracking-[-0.015em]">
              {single.ballot.competition_name}
            </h2>
            {single.ballot.closes_at && (
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {m.live_until({ at: formatClose(single.ballot.closes_at, single.ballot.time_zone) })}
              </span>
            )}
          </div>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <span aria-hidden data-live className="size-1.5 shrink-0 rounded-full bg-safelight" />
            <span className="truncate">
              {single.ballot.round_name} · {m.live_voting_open()}
            </span>
          </p>
        </div>

        <Button
          className="group h-11 w-full gap-2 text-sm font-medium no-underline"
          render={<Link to="/e/$slug/vote/$ballotId" params={{ slug: single.slug, ballotId: single.ballot.id }} />}
        >
          {m.live_vote_now()}
          <IconArrowRight
            aria-hidden
            size={16}
            className="transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5"
          />
        </Button>
      </div>
    );
  }

  return (
    <ul
      className={`${groupedSurface} divide-y divide-foreground/[0.06] transition-[opacity,transform] duration-250 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:translate-y-1.5`}
    >
      {ballots.map(({ ballot, slug }) => (
        <li key={ballot.id} className="flex items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate text-[0.9375rem] leading-snug font-semibold tracking-[-0.01em] text-foreground">
              {ballot.competition_name}
            </span>
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums">
              <span aria-hidden data-live className="size-1.5 shrink-0 rounded-full bg-safelight" />
              <span className="truncate">
                {ballot.round_name}
                {ballot.closes_at ? ` · ${m.live_until({ at: formatClose(ballot.closes_at, ballot.time_zone) })}` : ""}
              </span>
            </span>
          </div>
          <Button
            className="group h-9 shrink-0 gap-1 px-3.5 text-xs font-medium no-underline"
            render={<Link to="/e/$slug/vote/$ballotId" params={{ slug, ballotId: ballot.id }} />}
          >
            {m.live_vote()}
            <IconChevronRight
              aria-hidden
              size={14}
              className="transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5"
            />
          </Button>
        </li>
      ))}
    </ul>
  );
}

function ActiveEventRow({ event, now, locale }: { event: LiveEvent; now: Date; locale: Locale }) {
  const state = windowState(event, now);
  const when = whenLabel(event, now, locale);

  return (
    <Link
      to="/portal/$slug"
      params={{ slug: event.slug }}
      className="group flex items-center justify-between gap-3 px-4 py-3.5 no-underline transition-colors duration-150 ease-out focus-visible:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ui-ring-border) active:bg-muted/80 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/45"
    >
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-[0.9375rem] leading-snug font-semibold tracking-[-0.01em] text-foreground">
          {event.name}
        </span>
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums">
          <span
            aria-hidden
            data-live={state === "open" ? "" : undefined}
            className={`size-1.5 shrink-0 rounded-full ${windowDot[state]}`}
          />
          <span className="truncate">
            {event.organization_name} · {when}
          </span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
        {event.submission_count > 0 && (
          <span className="text-sm tabular-nums">{m.portal_photo_count({ count: event.submission_count })}</span>
        )}
        <IconChevronRight
          aria-hidden
          size={16}
          className="text-muted-foreground/50 transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5"
        />
      </span>
    </Link>
  );
}

function PastEventRow({ event, locale }: { event: LiveEvent; locale: Locale }) {
  const date = eventMonthYear(event, locale);
  const subtitle = date ? `${event.organization_name} · ${date}` : event.organization_name;

  return (
    <Link
      to="/portal/$slug"
      params={{ slug: event.slug }}
      className="group flex items-center justify-between gap-3 px-4 py-3.5 no-underline transition-colors duration-150 ease-out focus-visible:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ui-ring-border) active:bg-muted/80 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/45"
    >
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-[0.9375rem] leading-snug font-semibold tracking-[-0.01em] text-foreground">
          {event.name}
        </span>
        <span className="truncate text-sm text-muted-foreground tabular-nums">{subtitle}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
        {event.submission_count > 0 && (
          <span className="text-sm tabular-nums">{m.portal_photo_count({ count: event.submission_count })}</span>
        )}
        <IconChevronRight
          aria-hidden
          size={16}
          className="text-muted-foreground/50 transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5"
        />
      </span>
    </Link>
  );
}

function whenLabel(event: LiveEvent, now: Date, locale: Locale) {
  const state = windowState(event, now);
  const at = (iso: string) => clockTime(iso, { zone: event.time_zone, locale, now });

  if (state === "open") {
    return event.closes_at ? m.portal_open_until({ at: at(event.closes_at) }) : m.portal_open_now();
  }

  return event.opens_at ? m.portal_starts({ at: at(event.opens_at) }) : m.portal_not_started();
}

// Nothing is sent until they ask: a code sent on page load would go out again on every refresh or link preview,
// and five an hour is the limit.
export function PortalSignIn({
  initialEmail,
  callbackPath,
  title,
  body,
}: {
  initialEmail?: string;
  callbackPath: string;
  title?: string;
  body?: string;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();

  const { email, setEmail, otp, setOtp, otpSent, error, submitting, sendOtp, verifyOtp, changeEmail } =
    useEmailCodeSignIn({
      initialEmail,
      onSignedIn: async () => {
        await queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey });
        await router.invalidate();
      },
    });

  const google = () =>
    void authClient.signIn.social({
      provider: "google",
      callbackURL: new URL(callbackPath, window.location.origin).href,
    });

  const errorMessage = error && (error.step === "send" ? m.portal_send_failed() : m.portal_code_failed());

  return (
    <section className={`${groupedSurface} my-auto flex flex-col gap-6 p-5 sm:p-6`}>
      {otpSent ? (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            void verifyOtp(otp);
          }}
        >
          <div className="flex flex-col gap-1.5 text-center">
            <h1 className="text-2xl font-semibold tracking-[-0.02em]">{m.portal_check_email()}</h1>
            <p className="text-sm text-balance text-muted-foreground wrap-break-word">
              {m.portal_code_sent_to()}{" "}
              <span className="inline-block max-w-full font-medium text-foreground">
                <BreakableEmail email={email} />
              </span>
            </p>
          </div>
          <OTPInput
            aria-label={m.portal_code()}
            autoFocus
            maxLength={OTP_LENGTH}
            pattern="digits"
            value={otp}
            onValueChange={setOtp}
            onValueCommit={(code) => void verifyOtp(code)}
            disabled={submitting}
            className="self-center"
          >
            <OTPInputGroup>
              {Array.from({ length: OTP_LENGTH }, (_, i) => (
                <OTPInputSlot key={i} index={i} />
              ))}
            </OTPInputGroup>
          </OTPInput>
          <FormError>{errorMessage}</FormError>
          <div className="flex flex-col gap-2">
            <Button
              type="submit"
              data-variant="solid"
              className="h-12 text-base"
              disabled={submitting || otp.length < OTP_LENGTH}
            >
              {m.portal_verify()}
            </Button>
            <Button data-variant="ghost" className="h-11 text-sm" onClick={changeEmail}>
              {m.portal_other_email()}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex flex-col gap-1.5 text-center">
            <h1 className="text-2xl font-semibold tracking-[-0.02em]">{title ?? m.portal_title()}</h1>
            <p className="text-sm text-balance text-muted-foreground">{body ?? m.portal_sign_in_body()}</p>
          </div>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void sendOtp();
            }}
          >
            <Input
              type="email"
              aria-label={m.portal_email()}
              placeholder="you@example.com"
              autoComplete="email"
              required
              value={email}
              onValueChange={setEmail}
              className="h-12 text-base"
            />
            <FormError>{errorMessage}</FormError>
            <Button type="submit" data-variant="solid" className="h-12 text-base" disabled={submitting || !email}>
              {m.portal_send_code()}
            </Button>
          </form>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <Separator className="flex-1" />
            {m.portal_or()}
            <Separator className="flex-1" />
          </div>
          <Button className="h-12 gap-2.5 text-base [--button-bg:var(--ui-card)]" onClick={google}>
            <GoogleMark />
            {m.live_google()}
          </Button>
          <p className="text-center text-xs text-balance text-muted-foreground">{m.live_agreeing()}</p>
        </>
      )}
    </section>
  );
}
