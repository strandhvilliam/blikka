import { IconArrowLeft, IconArrowRight, IconPhoto, IconX } from "@tabler/icons-react";
import { useSuspenseQueries, useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ballotsQuery } from "@/api/ballots.ts";
import { guestCaller } from "@/api/caller.ts";
import { type LiveCompetition, type LiveParticipant, liveTopicsQuery, myParticipantQuery } from "@/api/live.ts";
import { EmptyState } from "@/components/EmptyState.tsx";
import { VotingCard } from "@/features/live/Finished.tsx";
import { clockTime, type NumberedTopic } from "@/features/live/LivePage.logic.ts";
import { roundState } from "@/lib/rounds.ts";
import { useNow } from "@/lib/useNow.ts";
import { windowDot, windowState } from "@/lib/window.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import mockPhoto1 from "./mock-photos/mock-photo-1.jpg";
import mockPhoto2 from "./mock-photos/mock-photo-2.jpg";
import mockPhoto3 from "./mock-photos/mock-photo-3.jpg";
import { PortalFooter, PortalShell, PortalSignIn } from "./PortalPage.tsx";

const route = getRouteApi("/portal/$slug");

// mock: stands in for submitted photo files until storage uploads are wired up.
const MOCK_PHOTOS = [mockPhoto1, mockPhoto2, mockPhoto3] as const;

const mockPhotoFor = (index: number) => MOCK_PHOTOS[index % MOCK_PHOTOS.length]!;

const pad = (n: number) => String(n).padStart(2, "0");

type SubmittedItem = {
  topic: NumberedTopic;
  photoUrl: string | null;
};

export function PortalEventPage() {
  const { session } = route.useRouteContext();
  const { competition } = route.useLoaderData();
  const search = route.useSearch();
  const router = useRouter();
  const callbackPath = router.buildLocation({ to: "/portal/$slug", params: { slug: competition.slug } }).href;

  return (
    <PortalShell>
      {!session ? (
        <PortalSignIn
          initialEmail={search.email}
          callbackPath={callbackPath}
          title={competition.name}
          body={m.portal_event_sign_in_body()}
        />
      ) : (
        <SignedInEvent competition={competition} email={session.email} />
      )}
    </PortalShell>
  );
}

function SignedInEvent({ competition, email }: { competition: LiveCompetition; email: string }) {
  const { data: participant } = useSuspenseQuery(myParticipantQuery(competition.id));

  if (!participant) {
    return <NotInEvent competition={competition} email={email} />;
  }

  return <EventDetail competition={competition} participant={participant} email={email} />;
}

function NotInEvent({ competition, email }: { competition: LiveCompetition; email: string }) {
  return (
    <section className="flex flex-1 flex-col gap-5">
      <BackToPortal />
      <div className="rounded-3xl bg-card [corner-shape:squircle]">
        <EmptyState icon={IconPhoto} title={competition.name} description={m.portal_not_in_event()} />
      </div>
      <PortalFooter email={email} />
    </section>
  );
}

function EventDetail({
  competition,
  participant,
  email,
}: {
  competition: LiveCompetition;
  participant: LiveParticipant;
  email: string;
}) {
  const [inspecting, setInspecting] = useState<SubmittedItem | null>(null);

  const [{ data: topics }, { data: ballots }] = useSuspenseQueries({
    queries: [
      liveTopicsQuery(competition.id, participant.id),
      ballotsQuery(guestCaller(competition.id), competition.id),
    ],
  });

  const now = useNow();
  const locale = getLocale();
  const at = (iso: string) => clockTime(iso, { zone: competition.time_zone, locale, now });

  const items: SubmittedItem[] = topics.map((topic, index) => ({
    topic: { ...topic, number: index + 1 },
    photoUrl: topic.status === "done" ? mockPhotoFor(index) : null,
  }));

  const done = items.filter((item) => item.topic.status === "done").length;
  const total = items.length;
  const state = windowState(competition, now);
  const openBallots = ballots.filter((ballot) => roundState(ballot, now) === "Open");
  const closedBallots = ballots.filter((ballot) => roundState(ballot, now) === "Closed");

  const statusText =
    state === "closed"
      ? m.live_closed()
      : state === "open"
        ? competition.closes_at
          ? m.live_closes({ at: at(competition.closes_at) })
          : m.live_open()
        : competition.opens_at
          ? m.live_from({ at: at(competition.opens_at) })
          : m.live_not_open_yet();

  return (
    <section className="flex flex-1 flex-col gap-5">
      <BackToPortal />

      <header className="flex flex-col gap-1 px-1">
        <h1 className="text-[1.75rem] leading-[1.15] font-semibold tracking-[-0.025em] text-balance">
          {competition.name}
        </h1>
        <p className="text-sm text-muted-foreground">{competition.organization_name}</p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              data-live={state === "open" ? "" : undefined}
              className={`size-1.5 shrink-0 rounded-full ${windowDot[state]}`}
            />
            {statusText}
          </span>
          {total > 0 && (
            <>
              <span aria-hidden className="text-muted-foreground/45">
                ·
              </span>
              <span className="font-mono text-xs">
                <span className="font-medium text-foreground">{pad(done)}</span>
                <span className="text-muted-foreground/60">/{pad(total)}</span>
              </span>
            </>
          )}
        </p>
      </header>

      {state !== "closed" && (total === 0 || done < total) && (
        <Link
          to="/e/$slug/live"
          params={{ slug: competition.slug }}
          className="group flex items-center justify-between gap-3 rounded-3xl bg-card px-4 py-3.5 text-sm font-medium text-foreground no-underline transition-colors duration-150 ease-out [corner-shape:squircle] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border) active:bg-card/80 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-card/90"
        >
          <span className="flex items-center gap-2">
            <span
              aria-hidden
              data-live={state === "open" ? "" : undefined}
              className={`size-1.5 shrink-0 rounded-full ${windowDot[state]}`}
            />
            {m.portal_go_to_live()}
          </span>
          <IconArrowRight
            aria-hidden
            size={16}
            className="shrink-0 text-muted-foreground transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5"
          />
        </Link>
      )}

      {openBallots.length > 0 && <VotingCard slug={competition.slug} ballots={openBallots} at={at} />}

      {openBallots.length === 0 && closedBallots.length > 0 && (
        <div className="flex flex-col gap-1 rounded-3xl bg-card px-4 py-4 [corner-shape:squircle]">
          <h2 className="text-sm font-semibold">{m.live_voting_closed()}</h2>
          <p className="text-sm text-muted-foreground">{m.live_voting_thanks()}</p>
        </div>
      )}

      {items.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <h2 className="px-1 text-sm font-medium text-muted-foreground">
            {items.length === 1 ? m.live_your_photo() : m.live_your_photos()}
          </h2>
          <div className="flex flex-col gap-4">
            {items.map((item) => (
              <FramedPrint
                key={item.topic.id}
                item={item}
                eventClosed={state === "closed"}
                onClick={item.photoUrl ? () => setInspecting(item) : undefined}
              />
            ))}
          </div>
        </div>
      )}

      <PortalFooter email={email} />
      <PhotoLightbox item={inspecting} onClose={() => setInspecting(null)} />
    </section>
  );
}

function BackToPortal() {
  return (
    <Link
      to="/portal"
      className="group -ml-1.5 inline-flex min-h-9 items-center gap-1.5 self-start rounded-full px-2.5 py-1.5 text-sm font-medium text-muted-foreground no-underline transition-[color,scale] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border) active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 pointer-coarse:min-h-11 [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground"
    >
      <IconArrowLeft
        aria-hidden
        size={16}
        className="transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:-translate-x-0.5"
      />
      {m.portal_title()}
    </Link>
  );
}

function FramedPrint({
  item,
  eventClosed,
  onClick,
}: {
  item: SubmittedItem;
  eventClosed: boolean;
  onClick?: () => void;
}) {
  const topicName = item.topic.name ?? m.live_topic({ n: item.topic.number });
  const emptyLabel = eventClosed || item.topic.status === "missed" ? m.live_missed() : m.portal_not_submitted();

  return (
    <figure className="overflow-hidden rounded-[28px] bg-card p-3 [corner-shape:squircle]">
      <button
        type="button"
        disabled={!onClick}
        onClick={onClick}
        className="block w-full overflow-hidden rounded-[16px] bg-muted transition-[scale] duration-150 ease-(--ease-snappy) [corner-shape:squircle] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border) enabled:cursor-zoom-in enabled:active:scale-[0.985] motion-reduce:transition-none motion-reduce:enabled:active:scale-100"
      >
        <div className="aspect-[4/5] w-full">
          {item.photoUrl ? (
            <img src={item.photoUrl} alt={topicName} className="size-full object-cover" />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-2 text-muted-foreground">
              <IconPhoto aria-hidden size={26} stroke={1.5} className="opacity-45" />
              <span className="text-sm">{emptyLabel}</span>
            </div>
          )}
        </div>
      </button>
      <figcaption className="flex items-baseline justify-between gap-3 px-2 pt-3 pb-1">
        <span className="truncate text-sm font-medium">{topicName}</span>
        <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">{pad(item.topic.number)}</span>
      </figcaption>
    </figure>
  );
}

function PhotoLightbox({ item, onClose }: { item: SubmittedItem | null; onClose: () => void }) {
  useEffect(() => {
    if (!item) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [item, onClose]);

  if (!item) {
    return null;
  }

  const topicName = item.topic.name ?? m.live_topic({ n: item.topic.number });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={topicName}
      onClick={onClose}
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm transition-opacity duration-200 ease-(--ease-snappy) starting:opacity-0"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="flex w-full max-w-sm flex-col gap-3 rounded-[28px] bg-card p-3 shadow-2xl transition-[opacity,scale] duration-200 ease-(--ease-snappy) [corner-shape:squircle] starting:opacity-0 motion-safe:starting:scale-95"
      >
        {item.photoUrl ? (
          <img
            src={item.photoUrl}
            alt={topicName}
            className="max-h-[70svh] w-full rounded-[16px] bg-muted object-contain [corner-shape:squircle]"
          />
        ) : (
          <div className="flex h-48 items-center justify-center rounded-[16px] bg-muted text-sm text-muted-foreground [corner-shape:squircle]">
            {m.live_no_photo_for_topic()}
          </div>
        )}
        <div className="flex items-center justify-between gap-3 px-2 pb-0.5">
          <div className="flex min-w-0 items-baseline gap-2">
            <span className="font-mono text-xs text-muted-foreground tabular-nums">{pad(item.topic.number)}</span>
            <span className="truncate text-sm font-medium">{topicName}</span>
          </div>
          <button
            type="button"
            aria-label={m.live_close()}
            onClick={onClose}
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-foreground transition-[scale,background-color] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border) active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-foreground/10"
          >
            <IconX aria-hidden size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
