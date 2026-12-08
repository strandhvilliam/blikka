import { IconArrowBackUp, IconChevronDown, IconPencil } from "@tabler/icons-react";
import { useMutation, useSuspenseQueries, useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { DrawerClose } from "@ui-sdk/react/drawer";
import { Popover, PopoverClose, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { useState } from "react";
import { type Ballot, ballotsQuery } from "@/api/ballots.ts";
import { guestCaller } from "@/api/caller.ts";
import { errorText } from "@/api/client.ts";
import {
  type LiveCompetition,
  type LiveParticipant,
  liveTopicsQuery,
  myParticipantQuery,
  removeEntryMutation,
} from "@/api/live.ts";
import { FormError } from "@/components/FormError.tsx";
import { LanguageSelect } from "@/components/LanguageSelect.tsx";
import { Sheet } from "@/components/Sheet.tsx";
import { Wordmark } from "@/components/Wordmark.tsx";
import { fullName } from "@/lib/names.ts";
import { formatReference } from "@/lib/reference.ts";
import { roundState } from "@/lib/rounds.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { forgetEntry } from "./entry.store.ts";
import { EntrySheet } from "./EntrySheet.tsx";
import { GuestBanner } from "./EventPage.tsx";
import { Finished } from "./Finished.tsx";
import { Big, Countdown, RefetchAt, Time } from "./LiveCountdown.tsx";
import { Focus, type Live, UploadSheet } from "./LiveFocus.tsx";
import { clockTime, countdown, type LiveView, liveView, type NumberedTopic } from "./LivePage.logic.ts";
import { Roll } from "./LiveRoll.tsx";

const route = getRouteApi("/e/$slug/live");

export function LivePage() {
  const loaded = route.useLoaderData();
  const { competition } = loaded;
  const { data: currentParticipant } = useSuspenseQuery(myParticipantQuery(competition.id));
  const participant = currentParticipant ?? loaded.participant;
  const topicsQuery = liveTopicsQuery(competition.id, participant.id);

  const [{ data: topics, dataUpdatedAt }, { data: ballots }] = useSuspenseQueries({
    queries: [topicsQuery, ballotsQuery(guestCaller(competition.id), competition.id)],
  });

  const now = new Date(dataUpdatedAt);
  const view = liveView(topics, competition, now);

  const [sheet, setSheet] = useState<{ topic: NumberedTopic; open: boolean } | null>(null);
  const [editing, setEditing] = useState(false);
  const [startingOver, setStartingOver] = useState(false);
  const uploaded = topics.some((topic) => topic.status === "done");
  const closed = !!competition.closes_at && new Date(competition.closes_at) <= now;

  const live: Live = {
    competition,
    participantId: participant.id,
    name: fullName(participant) || participant.email,
    topicsKey: topicsQuery.queryKey,
    now,
    upload: (topic) => setSheet({ topic, open: true }),
  };

  const inClass = competition.classes.find((c) => c.id === participant.class_id);
  const division = competition.divisions.find((d) => d.id === participant.division_id);
  const groups = [inClass?.name, division?.name].filter(Boolean).join(" · ");

  return (
    <div className="flex min-h-svh flex-col bg-muted">
      <GuestBanner competitionId={competition.id} />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 pt-2 pb-8 sm:px-5">
        <div className="flex items-center justify-between gap-4">
          <Wordmark />
          <EventMenu
            competition={competition}
            participant={participant}
            groups={groups}
            onEdit={() => setEditing(true)}
            // The photos belong to the entry, and a row the organizer added is theirs: Edit is enough for that one.
            startOver={closed || participant.added_in_advance ? "hidden" : uploaded ? "ask-crew" : "open"}
            onStartOver={() => setStartingOver(true)}
          />
        </div>
        {competition.closes_at && <RefetchAt at={competition.closes_at} queryKey={topicsQuery.queryKey} />}
        <h1 className="sr-only">{competition.name}</h1>
        {/* Only a number the participant typed in, their own or the one on the list they were added to, is theirs to
            show the crew; one the system handed out means nothing to them. */}
        {(competition.reference_mode === "typed" || participant.added_in_advance) && (
          // A bib stamp over the name rather than a pill or headline: clearly non-interactive, and the crew still read
          // the number at a glance.
          <div className="-mb-2 inline-flex h-7 items-center self-start overflow-hidden rounded-md border border-foreground/15 font-mono leading-none tabular-nums">
            <span
              aria-hidden
              className="flex h-full items-center border-r border-foreground/15 bg-foreground/[0.04] px-2 text-[0.6875rem] tracking-wider text-muted-foreground uppercase"
            >
              {m.live_number_short()}
            </span>
            <span className="px-2.5 text-sm font-semibold">
              <span className="sr-only">{m.live_your_number()} </span>
              {formatReference(competition, participant.reference)}
            </span>
          </div>
        )}
        {view.state === "finished" ? (
          <Finished view={view} competition={competition} participant={participant} ballots={ballots} now={now} />
        ) : (
          <>
            <Day view={view} live={live} />
            <Ballots competition={competition} ballots={ballots} now={now} />
          </>
        )}
      </main>
      <EntrySheet
        competition={competition}
        participant={participant}
        uploaded={uploaded}
        open={editing}
        onOpenChange={setEditing}
      />
      <StartOverSheet
        competition={competition}
        participant={participant}
        open={startingOver}
        onOpenChange={setStartingOver}
      />
      {sheet && (
        <UploadSheet
          topic={sheet.topic}
          open={sheet.open}
          onOpenChange={(open) => setSheet({ ...sheet, open })}
          competitionId={competition.id}
          participantId={participant.id}
        />
      )}
    </div>
  );
}

// Removing the entry to enter again from the beginning. The number stays free to type again.
function StartOverSheet({
  competition,
  participant,
  open,
  onOpenChange,
}: {
  competition: LiveCompetition;
  participant: LiveParticipant;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const remove = useMutation(removeEntryMutation(competition.id, participant.id));
  const navigate = useNavigate();
  const numbered = competition.reference_mode === "typed" || participant.added_in_advance;

  const confirm = async () => {
    try {
      await remove.mutateAsync();
    } catch {
      return;
    }

    forgetEntry(competition.id);
    void navigate({ to: "/e/$slug", params: { slug: competition.slug }, replace: true });
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={m.live_start_over_title()}
      description={
        numbered
          ? m.live_start_over_body_number({ number: formatReference(competition, participant.reference) })
          : m.live_start_over_body()
      }
    >
      <div className="flex flex-col gap-2">
        <FormError>
          {remove.error &&
            errorText(
              remove.error,
              {
                EntryLocked: m.live_start_over_refused_locked(),
                RegistrationClosed: m.live_entry_refused_closed(),
              },
              m.live_start_over_failed(),
            )}
        </FormError>
        <div className="grid grid-cols-2 gap-3">
          <DrawerClose className="h-12 rounded-full bg-transparent text-base">{m.live_start_over_keep()}</DrawerClose>
          <Button
            data-variant="destructive"
            className="h-12 rounded-full text-base"
            pendingAnnouncement={m.live_start_over_removing()}
            onClick={confirm}
          >
            {m.live_start_over_remove()}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

// The event in the top corner, opening on what's around the day: which event, who entered and the way to fix that,
// and the language.
function EventMenu({
  competition,
  participant,
  groups,
  onEdit,
  startOver,
  onStartOver,
}: {
  competition: LiveCompetition;
  participant: LiveParticipant;
  groups: string;
  onEdit: () => void;
  startOver: "open" | "ask-crew" | "hidden";
  onStartOver: () => void;
}) {
  return (
    <Popover>
      <PopoverTrigger className="flex h-9 min-w-0 items-center gap-1 rounded-full bg-card ps-3.5 pe-2.5 text-sm font-medium transition-[scale,background-color] duration-100 ease-out hover:bg-card/70 active:scale-[0.97] motion-reduce:active:scale-100">
        <span className="truncate">{competition.name}</span>
        <IconChevronDown aria-hidden size={16} className="shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-3 p-4">
        <div className="flex flex-col gap-0.5">
          <PopoverTitle className="leading-tight font-semibold text-balance wrap-anywhere">
            {competition.name}
          </PopoverTitle>
          <span className="text-sm text-muted-foreground wrap-anywhere">{competition.organization_name}</span>
        </div>
        <div className="flex flex-col gap-0.5 border-t border-border pt-3 text-sm">
          <span className="text-xs text-muted-foreground">{m.live_entered_as()}</span>
          <span className="truncate font-medium">{fullName(participant) || participant.email}</span>
          {fullName(participant) && <span className="truncate text-muted-foreground">{participant.email}</span>}
          {groups && <span className="truncate text-muted-foreground">{groups}</span>}
          {/* Side by side and the same size, Start over in muted ink; its confirm sheet guards a stray tap. */}
          <div className={`mt-2 grid gap-2 ${startOver === "open" ? "grid-cols-2" : ""}`}>
            <PopoverClose
              aria-haspopup="dialog"
              onClick={onEdit}
              className="relative flex h-8 items-center justify-center gap-1.5 rounded-full before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] px-2 whitespace-nowrap transition-[scale,background-color] duration-100 ease-out hover:bg-muted active:scale-[0.97] motion-reduce:active:scale-100 font-medium"
            >
              <IconPencil aria-hidden size={15} />
              {m.live_entry_edit()}
            </PopoverClose>
            {startOver === "open" && (
              <PopoverClose
                aria-haspopup="dialog"
                onClick={onStartOver}
                className="relative flex h-8 items-center justify-center gap-1.5 rounded-full before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] px-2 whitespace-nowrap transition-[scale,background-color] duration-100 ease-out hover:bg-muted active:scale-[0.97] motion-reduce:active:scale-100 text-muted-foreground"
              >
                <IconArrowBackUp aria-hidden size={15} />
                {m.live_start_over()}
              </PopoverClose>
            )}
          </div>
          {startOver === "ask-crew" && (
            <span className="pt-1 text-muted-foreground">{m.live_start_over_ask_crew()}</span>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
          <span className="text-sm font-medium">{m.live_language()}</span>
          <LanguageSelect />
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Day({ view, live }: { view: Exclude<LiveView, { state: "finished" }>; live: Live }) {
  const locale = getLocale();
  const at = (iso: string) => clockTime(iso, { zone: live.competition.time_zone, locale, now: live.now });

  if (view.state === "waiting") {
    return (
      <section className="grain-card flex flex-col items-center gap-2 rounded-3xl px-5 py-8 text-center [corner-shape:squircle]">
        {view.startsAt ? (
          <Countdown at={view.startsAt} queryKey={live.topicsKey}>
            {(left) =>
              left !== null ? (
                <>
                  <span className="text-sm text-muted-foreground">
                    {m.live_starts()} <Time at={view.startsAt!}>{at(view.startsAt!)}</Time>
                  </span>
                  <Big>{countdown(left)}</Big>
                </>
              ) : (
                <>
                  <span className="text-sm text-muted-foreground">{m.live_starts()}</span>
                  <Big>{at(view.startsAt!)}</Big>
                </>
              )
            }
          </Countdown>
        ) : (
          <h2 className="text-[1.75rem] leading-tight font-semibold tracking-tight">{m.live_starts_later()}</h2>
        )}
        <p className="text-sm text-balance text-muted-foreground">
          {m.live_topics({ count: view.total })} · {m.live_show_up()}
        </p>
      </section>
    );
  }

  if (view.state === "roll") {
    return <Roll view={view} live={live} />;
  }

  return <Focus key={view.current.id} view={view} live={live} />;
}

function Ballots({
  competition,
  ballots,
  now,
}: {
  competition: LiveCompetition;
  ballots: ReadonlyArray<Ballot>;
  now: Date;
}) {
  const open = ballots.filter((ballot) => roundState(ballot, now) === "Open");

  if (open.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-1 pt-2">
      <h2 className="px-1 text-sm font-medium text-muted-foreground">{m.live_voting_open()}</h2>
      <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl bg-card">
        {open.map((ballot) => (
          <li key={ballot.id} className="flex min-h-15 items-center gap-3 px-4 py-2.5">
            <span className="min-w-0 flex-1 font-medium wrap-anywhere">{ballot.round_name}</span>
            <Link
              to="/e/$slug/vote/$ballotId"
              params={{ slug: competition.slug, ballotId: ballot.id }}
              className="flex h-10 items-center rounded-full border border-border px-4 text-sm font-medium"
            >
              {ballot.submitted_at ? m.live_see_votes() : m.live_vote()}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
