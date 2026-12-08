import { IconArrowRight, IconChevronRight, IconPhoto } from "@tabler/icons-react";
import { useQueryClient, useSuspenseQueries } from "@tanstack/react-query";
import { getRouteApi, Link, useRouter } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import type { ReactNode } from "react";
import { ballotsQuery } from "@/api/ballots.ts";
import { sessionCaller } from "@/api/caller.ts";
import { type LiveEvent, myEventsQuery } from "@/api/live.ts";
import { sessionQuery } from "@/api/session.ts";
import { BreakableEmail } from "@/components/BreakableEmail.tsx";
import { EmailCodeSignIn } from "@/components/EmailCodeSignIn.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { LanguageSelect } from "@/components/LanguageSelect.tsx";
import { Wordmark } from "@/components/Wordmark.tsx";
import { clockTime } from "@/lib/timeZone.ts";
import { useBrowserValue } from "@/lib/useBrowserValue.ts";
import { useNow } from "@/lib/useNow.ts";
import { windowDot, windowState } from "@/lib/window.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale, type Locale } from "@/paraglide/runtime.js";
import { PortalAccountPopover, type PortalUser } from "./PortalAccountPopover.tsx";
import {
  eventMonthYear,
  openPortalBallots,
  type PortalBallot,
  type PortalSummary,
  portalSummary,
  splitPortalEvents,
} from "./PortalPage.logic.ts";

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
    <PortalShell session={session}>
      {session ? (
        <PortalHome userId={session.id} user={session} />
      ) : (
        <PortalSignIn initialEmail={search.email} callbackPath={callbackPath} />
      )}
    </PortalShell>
  );
}

export function PortalShell({ session, children }: { session?: PortalUser | null; children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col bg-muted">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 pt-2 pb-8 sm:px-5">
        <div className="flex h-12 items-center justify-between gap-4">
          <Wordmark />
          {session ? <PortalAccountPopover user={session} /> : <LanguageSelect />}
        </div>
        {children}
      </main>
    </div>
  );
}

function PortalHome({ userId, user }: { userId: string; user: PortalUser }) {
  const [{ data: events }, { data: ballots }] = useSuspenseQueries({
    queries: [myEventsQuery(userId), ballotsQuery(sessionCaller(userId))],
  });

  const now = useNow();
  const locale = getLocale();
  const { active, past } = splitPortalEvents(events, now);
  const pendingBallots = openPortalBallots(ballots, events, now);
  const summary = portalSummary(events, locale);
  const showPastHeading = active.length > 0 || pendingBallots.length > 0;
  const trimmedName = user.name.trim();
  const hasName = trimmedName.length > 0 && trimmedName !== user.email;

  return (
    <section className="flex flex-1 flex-col gap-6">
      <div className="flex flex-col gap-3.5">
        <header className="mt-1 flex flex-col gap-0.5 px-1">
          <h1 className="text-[1.75rem] leading-[1.12] font-semibold tracking-[-0.025em] wrap-break-word text-foreground">
            {hasName ? trimmedName : m.portal_title()}
          </h1>
          <p className="truncate text-sm text-muted-foreground">
            <BreakableEmail email={user.email} />
            {summary.sinceLabel ? ` · ${m.portal_member_since({ date: summary.sinceLabel })}` : ""}
          </p>
        </header>

        {events.length > 0 && <PortalSummaryCard summary={summary} />}
      </div>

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
    </section>
  );
}

function PortalSummaryCard({ summary }: { summary: PortalSummary }) {
  const hasAnyPhotos = summary.clubs.some((club) => club.photos > 0);

  return (
    <div className={`${groupedSurface} divide-y divide-foreground/[0.06]`}>
      <dl className="grid grid-cols-3 divide-x divide-foreground/[0.06] tabular-nums">
        <div className="flex flex-col gap-0.5 px-4 py-3.5">
          <dt className="order-2 text-xs text-muted-foreground">
            {m.portal_stat_photos({ count: summary.totalPhotos })}
          </dt>
          <dd className="order-1 text-[1.25rem] leading-tight font-semibold tracking-[-0.02em] text-foreground">
            {summary.totalPhotos}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5 px-4 py-3.5">
          <dt className="order-2 text-xs text-muted-foreground">
            {m.portal_stat_events({ count: summary.totalEvents })}
          </dt>
          <dd className="order-1 text-[1.25rem] leading-tight font-semibold tracking-[-0.02em] text-foreground">
            {summary.totalEvents}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5 px-4 py-3.5">
          <dt className="order-2 text-xs text-muted-foreground">
            {m.portal_stat_clubs({ count: summary.clubs.length })}
          </dt>
          <dd className="order-1 text-[1.25rem] leading-tight font-semibold tracking-[-0.02em] text-foreground">
            {summary.clubs.length}
          </dd>
        </div>
      </dl>

      {summary.clubs.length > 0 && (
        <ul
          className={`grid gap-x-4 gap-y-1.5 px-4 py-3 text-xs ${
            hasAnyPhotos ? "grid-cols-[minmax(0,1fr)_auto_auto]" : "grid-cols-[minmax(0,1fr)_auto]"
          }`}
        >
          {summary.clubs.map((club) => (
            <li key={club.name} className="col-span-full grid grid-cols-subgrid items-baseline">
              <span className="truncate font-medium text-foreground">{club.name}</span>
              <span className="text-right text-muted-foreground tabular-nums">
                {m.portal_event_count({ count: club.events })}
              </span>
              {hasAnyPhotos && (
                <span className="text-right text-muted-foreground tabular-nums">
                  {club.photos > 0 ? m.portal_photo_count({ count: club.photos }) : ""}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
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
  const origin = useBrowserValue(() => window.location.origin, "");

  return (
    <section className="grain-card my-auto flex flex-col gap-6 overflow-hidden rounded-3xl p-5 sm:p-6 [corner-shape:squircle]">
      <EmailCodeSignIn
        variant="portal"
        initialEmail={initialEmail}
        callbackURL={origin ? new URL(callbackPath, origin).href : callbackPath}
        onSignedIn={async () => {
          await queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey });
          await router.invalidate();
        }}
        copy={{
          title: title ?? m.portal_title(),
          body: body ?? m.portal_sign_in_body(),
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
          errorMessage: (error) => (error.step === "send" ? m.portal_send_failed() : m.portal_code_failed()),
        }}
      />
    </section>
  );
}
