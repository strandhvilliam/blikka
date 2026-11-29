import { IconCheck, IconChevronDown, IconClock, IconLock, IconPencil, IconPhoto } from "@tabler/icons-react";
import { type QueryKey, useMutation, useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@ui-sdk/react/drawer";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { type ReactNode, useEffect, useState } from "react";
import { ballotsQuery } from "@/api/ballots.ts";
import { guestCaller } from "@/api/caller.ts";
import { errorText } from "@/api/client.ts";
import { type LiveCompetition, liveTopicsQuery, myParticipantQuery, submitMutation } from "@/api/live.ts";
import { FormError } from "@/components/FormError.tsx";
import { useRefetchAt } from "@/lib/live.ts";
import { formatReference } from "@/lib/reference.ts";
import { roundState } from "@/lib/rounds.ts";
import { EntrySheet } from "./EntrySheet.tsx";
import { GuestBanner, Wordmark } from "./EventPage.tsx";
import { LanguageSelect } from "./LanguageSelect.tsx";
import { clockTime, countdown, type LiveView, liveView, type NumberedTopic, replaceable } from "./LivePage.logic.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";

const route = getRouteApi("/e/$slug_/live");

// What the page needs to act on a topic: the event, the query to refetch, and the way to open the upload sheet.
type Live = {
  competition: LiveCompetition;
  topicsKey: QueryKey;
  now: Date;
  upload: (topic: NumberedTopic) => void;
};

export function LivePage() {
  const loaded = route.useLoaderData();
  const { competition } = loaded;
  // As the participant edits their entry, the card follows.
  const participant = useQuery(myParticipantQuery(competition.id)).data ?? loaded.participant;
  const topicsQuery = liveTopicsQuery(competition.id, participant.id);
  const { data: topics = [], dataUpdatedAt } = useQuery(topicsQuery);
  // The view is as of the last fetch, and a fetch follows every moment a topic or the event opens or closes.
  const now = new Date(dataUpdatedAt);
  const view = liveView(topics, competition, now);

  const [sheet, setSheet] = useState<{ topic: NumberedTopic; open: boolean } | null>(null);
  const [editing, setEditing] = useState(false);

  const live: Live = {
    competition,
    topicsKey: topicsQuery.queryKey,
    now,
    upload: (topic) => setSheet({ topic, open: true }),
  };

  const inClass = competition.classes.find((c) => c.id === participant.class_id);
  const division = competition.divisions.find((d) => d.id === participant.division_id);

  return (
    <div className="flex min-h-svh flex-col">
      <GuestBanner competitionId={competition.id} />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 pt-2 pb-8 sm:px-5">
        <div className="flex items-center justify-between">
          <Wordmark />
          <LanguageSelect />
        </div>
        {competition.closes_at && <RefetchAt at={competition.closes_at} queryKey={topicsQuery.queryKey} />}
        <h1 className="text-xl leading-tight font-semibold tracking-tight text-balance wrap-anywhere">
          {competition.name}
        </h1>
        {/* The card is the way into the participant's own registration, the place they'd look for what's wrong. */}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setEditing(true)}
          className="relative flex items-end justify-between gap-4 rounded-2xl bg-muted px-4 py-3 text-left transition-[scale] duration-150 ease-(--ease-snappy) active:scale-[0.98] motion-reduce:active:scale-100"
        >
          <span className="flex flex-col">
            <span className="text-xs font-medium text-muted-foreground">{m.live_your_number()}</span>
            <span className="font-mono text-[2.5rem] leading-none font-semibold tracking-tight tabular-nums">
              {formatReference(competition, participant.reference)}
            </span>
          </span>
          <span className="flex min-w-0 flex-col items-end text-right text-sm">
            <span className="max-w-full truncate font-medium">{participant.name || participant.email}</span>
            {(inClass || division) && (
              <span className="max-w-full truncate text-muted-foreground">
                {[inClass?.name, division?.name].filter(Boolean).join(" · ")}
              </span>
            )}
          </span>
          <span className="absolute top-2.5 right-3 flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <IconPencil aria-hidden size={13} />
            {m.live_entry_edit()}
          </span>
        </button>
        <Day view={view} live={live} />
        <Ballots competition={competition} />
      </main>
      <EntrySheet
        competition={competition}
        participant={participant}
        uploaded={topics.some((topic) => topic.status === "done")}
        open={editing}
        onOpenChange={setEditing}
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

function Day({ view, live }: { view: LiveView; live: Live }) {
  const locale = getLocale();
  const at = (iso: string) => clockTime(iso, { zone: live.competition.time_zone, locale, now: live.now });

  if (view.state === "waiting") {
    return (
      <section className="flex flex-col items-center gap-2 rounded-3xl border border-border bg-card px-5 py-8 text-center">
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

  if (view.state === "list") {
    const closes = live.competition.closes_at;

    return (
      <section className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-3">
          <h2 className="text-[1.75rem] leading-tight font-semibold tracking-tight tabular-nums">
            {m.live_done_of({ done: view.done, total: view.total })}
          </h2>
          {closes && <Deadline at={closes} live={live} />}
        </div>
        <Progress
          aria-label={m.live_done_of({ done: view.done, total: view.total })}
          value={view.done}
          max={view.total}
        >
          <ProgressTrack className="h-1.5 rounded-full">
            <ProgressIndicator className="rounded-full bg-safelight motion-safe:transition-[width] motion-safe:duration-500 motion-safe:ease-(--ease-snappy)" />
          </ProgressTrack>
        </Progress>
        <TopicList topics={view.topics} live={live} />
      </section>
    );
  }

  if (view.state === "focus") {
    const { current, past, upcoming, total } = view;
    const done = past.filter((topic) => topic.status === "done").length;

    return (
      <section className="flex flex-col gap-3">
        {past.length > 0 && (
          <Collapsible className="border-0 bg-transparent p-0">
            <CollapsibleTrigger className="group flex h-11 w-full items-center gap-2 rounded-xl px-1 text-sm font-medium text-muted-foreground">
              {done > 0 && <IconCheck aria-hidden size={16} className="text-leaf-ink" />}
              {[
                done > 0 && m.live_done_count({ count: done }),
                past.length > done && m.live_missed_count({ count: past.length - done }),
              ]
                .filter(Boolean)
                .join(" · ")}
              <IconChevronDown
                aria-hidden
                size={16}
                className="ms-auto motion-safe:transition-transform motion-safe:duration-200 group-data-open:rotate-180"
              />
            </CollapsibleTrigger>
            <CollapsiblePanel>
              <TopicList topics={past} live={live} />
            </CollapsiblePanel>
          </Collapsible>
        )}
        <article
          key={current.id}
          className="flex flex-col gap-5 rounded-3xl border border-border bg-card p-5 transition-[opacity,translate] duration-300 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:translate-y-2"
        >
          <div className="flex flex-col gap-1">
            {total > 1 && (
              <span className="text-sm text-muted-foreground">
                {m.live_topic_of({ n: current.number, total: total })}
              </span>
            )}
            <h2 className="text-[2rem] leading-[1.1] font-semibold tracking-tight text-balance wrap-anywhere">
              {current.name ?? m.live_topic({ n: current.number })}
            </h2>
          </div>
          {current.status === "open" ? (
            <>
              {current.closes_at && <Deadline at={current.closes_at} live={live} large />}
              <Button data-variant="solid" className="h-12 text-base" onClick={() => live.upload(current)}>
                <IconPhoto aria-hidden size={20} />
                {m.live_upload()}
              </Button>
            </>
          ) : current.opens_at ? (
            <Countdown at={current.opens_at} queryKey={live.topicsKey}>
              {(left) => (
                <p className="flex items-center gap-2 text-muted-foreground">
                  <IconLock aria-hidden size={18} />
                  {left !== null ? (
                    <span>
                      {m.live_opens({ at: at(current.opens_at!) })} ·{" "}
                      <Time at={current.opens_at!}>{countdown(left)}</Time>
                    </span>
                  ) : (
                    <span>{m.live_opens({ at: at(current.opens_at!) })}</span>
                  )}
                </p>
              )}
            </Countdown>
          ) : (
            <p className="flex items-center gap-2 text-muted-foreground">
              <IconLock aria-hidden size={18} />
              {m.live_not_open_yet()}
            </p>
          )}
        </article>
        {upcoming.length > 0 && (
          <div className="flex flex-col gap-1 pt-2">
            <h3 className="px-1 text-sm font-medium text-muted-foreground">{m.live_up_next()}</h3>
            <TopicList topics={upcoming} live={live} />
          </div>
        )}
      </section>
    );
  }

  const allDone = view.done === view.total;
  const open = view.closed ? [] : view.topics.filter((topic) => replaceable(topic, live.now));

  const until = open.every((topic) => topic.closes_at)
    ? open.map((topic) => topic.closes_at!).toSorted((a, b) => Date.parse(b) - Date.parse(a))[0]
    : null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-card px-5 py-7 text-center">
        {allDone && (
          <span className="flex size-11 items-center justify-center rounded-full bg-leaf/14 text-leaf-ink">
            <IconCheck aria-hidden size={24} stroke={2.5} />
          </span>
        )}
        <h2 className="text-[1.75rem] leading-tight font-semibold tracking-tight tabular-nums">
          {allDone ? m.live_all_done() : m.live_you_did({ done: view.done, total: view.total })}
        </h2>
        <p className="text-sm text-balance text-muted-foreground">
          {view.closed
            ? m.live_closed()
            : open.length === 0
              ? m.live_nothing_left()
              : until
                ? m.live_replace_until({ at: at(until) })
                : m.live_replace_anytime()}
        </p>
      </div>
      <TopicList topics={view.topics} live={live} readOnly={view.closed} />
    </section>
  );
}

function TopicList({ topics, live, readOnly }: { topics: NumberedTopic[]; live: Live; readOnly?: boolean }) {
  const locale = getLocale();
  const at = (iso: string) => clockTime(iso, { zone: live.competition.time_zone, locale, now: live.now });

  const detail = (topic: NumberedTopic): ReactNode => {
    if (topic.status === "done") {
      return (
        <span className="flex items-center gap-1 text-leaf-ink">
          <IconCheck aria-hidden size={14} stroke={2.5} />
          {m.live_done()}
        </span>
      );
    }

    if (topic.status === "missed") {
      return m.live_missed();
    }

    if (topic.status === "locked") {
      return topic.opens_at ? m.live_opens({ at: at(topic.opens_at) }) : m.live_not_open_yet();
    }

    // The event's own closing shows once, above the list.
    return topic.closes_at && topic.closes_at !== live.competition.closes_at ? (
      <Deadline at={topic.closes_at} live={live} />
    ) : null;
  };

  return (
    <ul className="flex flex-col divide-y divide-border border-y border-border">
      {topics.map((topic) => (
        <li key={topic.id} className="flex min-h-15 items-center gap-3 py-2.5">
          <span className="w-6 shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
            {String(topic.number).padStart(2, "0")}
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <span
              className={`font-medium wrap-anywhere ${topic.status === "locked" || topic.status === "missed" ? "text-muted-foreground" : ""}`}
            >
              {topic.name ?? m.live_topic({ n: topic.number })}
            </span>
            {detail(topic) && <span className="text-sm text-muted-foreground">{detail(topic)}</span>}
          </div>
          {!readOnly && topic.status === "open" && (
            <Button className="h-10 shrink-0" onClick={() => live.upload(topic)}>
              {m.live_upload_short()}
            </Button>
          )}
          {!readOnly && replaceable(topic, live.now) && (
            <Button
              data-variant="ghost"
              className="h-10 shrink-0 text-muted-foreground"
              onClick={() => live.upload(topic)}
            >
              {m.live_replace()}
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

// "Closes 14:00", and in the last hour a countdown: large on the focus card, in the corner otherwise.
function Deadline({ at, live, large }: { at: string; live: Live; large?: boolean }) {
  const locale = getLocale();

  return (
    <Countdown at={at} queryKey={live.topicsKey}>
      {(left) =>
        left === null ? (
          <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <IconClock aria-hidden size={15} />
            {m.live_closes({ at: clockTime(at, { zone: live.competition.time_zone, locale, now: live.now }) })}
          </span>
        ) : large ? (
          <p className="flex items-baseline gap-2">
            <Time
              at={at}
              className={`text-[2.5rem] leading-none font-semibold tracking-tighter ${left < 5 * 60_000 ? "text-safelight-ink" : ""}`}
            >
              {countdown(left)}
            </Time>
            <span className="text-muted-foreground">{m.live_left()}</span>
          </p>
        ) : (
          <span className="text-sm text-muted-foreground">
            <Time at={at} className="font-medium text-foreground">
              {countdown(left)}
            </Time>{" "}
            {m.live_left()}
          </span>
        )
      }
    </Countdown>
  );
}

const hour = 60 * 60 * 1000;

// setTimeout fires at once for a wait longer than this.
const longestTimeout = 2 ** 31 - 1;

// Hands its children the time left once it's under an hour, ticking by the second, and null before. The topics are
// fetched again when the moment arrives, since the Api is what opens and closes them.
function Countdown({
  at,
  queryKey,
  children,
}: {
  at: string;
  queryKey: QueryKey;
  children: (left: number | null) => ReactNode;
}) {
  const [now, setNow] = useState(() => Date.now());
  const left = Date.parse(at) - now;

  useRefetchAt(at, queryKey);

  useEffect(() => {
    if (left <= 0) {
      return;
    }

    const timer = setTimeout(() => setNow(Date.now()), left > hour ? Math.min(left - hour, longestTimeout) : 1000);

    return () => clearTimeout(timer);
  }, [left]);

  return children(left > hour ? null : left);
}

function RefetchAt({ at, queryKey }: { at: string; queryKey: QueryKey }) {
  useRefetchAt(at, queryKey);

  return null;
}

// A time or countdown in the numbers' typeface. The server and the browser render it a moment apart, so a ticking
// value may differ between them.
function Time({ at, className = "", children }: { at: string; className?: string; children: ReactNode }) {
  return (
    <time dateTime={at} suppressHydrationWarning className={`font-mono tabular-nums ${className}`}>
      {children}
    </time>
  );
}

function Big({ children }: { children: ReactNode }) {
  return (
    <span
      suppressHydrationWarning
      className="font-mono text-[3rem] leading-none font-semibold tracking-tighter tabular-nums"
    >
      {children}
    </span>
  );
}

type Upload =
  | { step: "pick" }
  | { step: "uploading"; file: string; percent: number }
  | { step: "uploaded"; file: string };

// mock: stands in for the upload. It reports a short made-up progress; the real upload to storage replaces it.
const fakeUpload = (onProgress: (percent: number) => void) =>
  new Promise<void>((resolve) => {
    let percent = 0;

    const tick = setInterval(() => {
      percent = Math.min(100, percent + 9 + Math.random() * 14);
      onProgress(percent);

      if (percent === 100) {
        clearInterval(tick);
        resolve();
      }
    }, 110);
  });

function UploadSheet({
  topic,
  open,
  onOpenChange,
  competitionId,
  participantId,
}: {
  topic: NumberedTopic;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  competitionId: string;
  participantId: string;
}) {
  const submit = useMutation(submitMutation(competitionId, participantId));
  const [upload, setUpload] = useState<Upload>({ step: "pick" });

  const start = async () => {
    // mock: stands in for the photo picker. The real one opens the camera roll and uploads the chosen file.
    const file = `IMG_${Math.floor(1000 + Math.random() * 9000)}.JPG`;

    setUpload({ step: "uploading", file, percent: 0 });
    await fakeUpload((percent) => setUpload({ step: "uploading", file, percent }));

    try {
      await submit.mutateAsync(topic.id);
    } catch {
      setUpload({ step: "pick" });

      return;
    }

    setUpload({ step: "uploaded", file });
    setTimeout(() => onOpenChange(false), 700);
  };

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) {
          setUpload({ step: "pick" });
          submit.reset();
        }
      }}
      // An upload under way isn't thrown away by a stray swipe.
      dismissible={upload.step === "pick"}
    >
      <DrawerBackdrop className="bg-black/30" />
      <DrawerContent className="gap-5 rounded-t-3xl border-0 shadow-none px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <span aria-hidden className="mx-auto h-1 w-10 shrink-0 rounded-full bg-border" />
        <div className="flex flex-col gap-1">
          <DrawerTitle className="text-xl font-semibold tracking-tight">
            {topic.status === "done" ? m.live_replace_photo() : m.live_upload()}
          </DrawerTitle>
          <DrawerDescription className="text-muted-foreground wrap-anywhere">
            {m.live_topic({ n: topic.number })}
            {topic.name && ` · ${topic.name}`}
          </DrawerDescription>
        </div>
        {upload.step === "pick" ? (
          <>
            <button
              type="button"
              onClick={() => void start()}
              className="flex h-40 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-muted/50 font-medium transition-[scale,background-color] duration-150 ease-(--ease-snappy) hover:bg-muted active:scale-[0.98] motion-reduce:active:scale-100"
            >
              <IconPhoto aria-hidden size={32} stroke={1.5} className="text-muted-foreground" />
              {m.live_choose_photo()}
            </button>
            <FormError>
              {submit.error &&
                errorText(submit.error, { TopicNotOpen: m.live_not_open_anymore() }, m.live_upload_failed())}
            </FormError>
            <DrawerClose className="h-11">{m.live_cancel()}</DrawerClose>
          </>
        ) : (
          <div className="flex h-40 flex-col justify-center gap-3 rounded-2xl bg-muted/50 px-4">
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
                {upload.step === "uploaded" ? (
                  <IconCheck aria-hidden size={20} stroke={2.5} className="text-leaf-ink" />
                ) : (
                  <IconPhoto aria-hidden size={20} className="text-muted-foreground" />
                )}
              </span>
              <div className="flex min-w-0 flex-col">
                <span className="truncate font-mono text-sm">{upload.file}</span>
                <span aria-live="polite" className="text-sm text-muted-foreground">
                  {upload.step === "uploaded" ? m.live_uploaded() : m.live_uploading()}
                </span>
              </div>
            </div>
            <Progress
              aria-label={m.live_uploading()}
              value={upload.step === "uploaded" ? 100 : Math.round(upload.percent)}
              className="min-w-0"
            >
              <ProgressTrack className="h-1.5 rounded-full">
                <ProgressIndicator
                  className={`rounded-full motion-safe:transition-[width] motion-safe:duration-150 ${upload.step === "uploaded" ? "bg-leaf" : "bg-safelight"}`}
                />
              </ProgressTrack>
            </Progress>
          </div>
        )}
      </DrawerContent>
    </Drawer>
  );
}

function Ballots({ competition }: { competition: LiveCompetition }) {
  const { data: ballots = [] } = useQuery(ballotsQuery(guestCaller(competition.id), competition.id));
  const open = ballots.filter((ballot) => roundState(ballot) === "Open");

  if (open.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-1 pt-2">
      <h2 className="px-1 text-sm font-medium text-muted-foreground">{m.live_voting_open()}</h2>
      <ul className="flex flex-col divide-y divide-border border-y border-border">
        {open.map((ballot) => (
          <li key={ballot.id} className="flex min-h-15 items-center gap-3 py-2.5">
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
