import {
  IconArrowBackUp,
  IconAspectRatio,
  IconCheck,
  IconChevronDown,
  IconClock,
  IconLock,
  IconPencil,
  IconPhoto,
  IconPlus,
  IconX,
} from "@tabler/icons-react";
import { type QueryKey, useMutation, useQuery } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { DrawerClose } from "@ui-sdk/react/drawer";
import { Popover, PopoverClose, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ballotsQuery } from "@/api/ballots.ts";
import { guestCaller } from "@/api/caller.ts";
import { errorText } from "@/api/client.ts";
import {
  type LiveCompetition,
  type LiveParticipant,
  liveTopicsQuery,
  myParticipantQuery,
  removeEntryMutation,
  submitMutation,
} from "@/api/live.ts";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { FormError } from "@/components/FormError.tsx";
import { useRefetchAt } from "@/lib/live.ts";
import { formatReference } from "@/lib/reference.ts";
import { roundState } from "@/lib/rounds.ts";
import { forgetEntry } from "./entry.store.ts";
import { EntrySheet } from "./EntrySheet.tsx";
import { GuestBanner, Wordmark } from "./EventPage.tsx";
import { LanguageSelect } from "./LanguageSelect.tsx";
import { Sheet } from "./Sheet.tsx";
import {
  aspectLabel,
  clockTime,
  countdown,
  fillRoll,
  formatFileSize,
  type LiveView,
  liveView,
  type NumberedTopic,
  replaceable,
  type RollSlot,
  rollState,
  shotAt,
} from "./LivePage.logic.ts";
import { m } from "@/paraglide/messages.js";
import { fullName } from "@/lib/names.ts";
import { getLocale } from "@/paraglide/runtime.js";
import { useGreyDocument } from "./useGreyDocument.ts";

const route = getRouteApi("/e/$slug_/live");

// What the page needs to act on a topic: the event, the query to refetch, and the way to open the upload sheet.
type Live = {
  competition: LiveCompetition;
  participantId: string;
  // What the participant is called on their roll: their name, or the email for someone who has none.
  name: string;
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
  const [startingOver, setStartingOver] = useState(false);
  const uploaded = topics.some((topic) => topic.status === "done");
  const closed = !!competition.closes_at && new Date(competition.closes_at) <= now;

  useGreyDocument();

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
          // A chip over the name rather than a headline of its own: the day below is the headline, and the crew
          // still read the number at a glance.
          <div className="-mb-2 flex h-8 items-center gap-1.5 self-start rounded-full bg-card ps-3 pe-3.5">
            <span aria-hidden className="font-mono text-[0.6875rem] leading-none text-muted-foreground uppercase">
              {m.live_number_short()}
            </span>
            <span className="font-mono text-base leading-none font-semibold tabular-nums">
              <span className="sr-only">{m.live_your_number()} </span>
              {formatReference(competition, participant.reference)}
            </span>
          </div>
        )}
        <Day view={view} live={live} />
        <Ballots competition={competition} />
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

function Day({ view, live }: { view: LiveView; live: Live }) {
  const locale = getLocale();
  const at = (iso: string) => clockTime(iso, { zone: live.competition.time_zone, locale, now: live.now });

  if (view.state === "waiting") {
    return (
      <section className="flex flex-col items-center gap-2 rounded-2xl bg-card px-5 py-8 text-center">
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

  if (view.state === "focus") {
    return <Focus key={view.current.id} view={view} live={live} />;
  }

  const allDone = view.done === view.total;
  const open = view.closed ? [] : view.topics.filter((topic) => replaceable(topic, live.now));

  const until = open.every((topic) => topic.closes_at)
    ? open.map((topic) => topic.closes_at!).toSorted((a, b) => Date.parse(b) - Date.parse(a))[0]
    : null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-card px-5 py-7 text-center">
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

// One topic at a time: a 4:5 viewfinder for picking and previewing a photo, with the action anchored at the bottom.
function Focus({ view, live }: { view: Extract<LiveView, { state: "focus" }>; live: Live }) {
  const { current, past, upcoming, total } = view;
  const submit = useMutation(submitMutation(live.competition.id, live.participantId));
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [dimensions, setDimensions] = useState<{ url: string; width: number; height: number } | null>(null);
  const [fit, setFit] = useState<"cover" | "contain">("contain");
  const [uploading, setUploading] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const url = photo?.url;

    return () => {
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [photo?.url]);

  const locale = getLocale();
  const at = (iso: string) => clockTime(iso, { zone: live.competition.time_zone, locale, now: live.now });
  const pad = (n: number) => String(n).padStart(2, "0");
  const topicName = current.name ?? m.live_topic({ n: current.number });
  const isOpen = current.status === "open";
  const done = past.filter((topic) => topic.status === "done").length;
  const photoDimensions = photo && dimensions?.url === photo.url ? dimensions : null;

  const openPicker = () => inputRef.current?.click();

  const clear = () => {
    setPhoto(null);
    submit.reset();
  };

  const upload = async () => {
    if (!photo || uploading !== null) {
      return;
    }

    submit.reset();
    setUploading(0);
    // mock: stands in for the storage upload; the real one sends photo.file with its own progress.
    await fakeUpload((percent) => setUploading(percent));

    try {
      await submit.mutateAsync(current.id);
    } catch {
      setUploading(null);

      return;
    }

    setUploading(null);
  };

  return (
    <section className="flex flex-1 flex-col gap-3 last:-mb-8">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";

          if (!file) {
            return;
          }

          setPhoto(photoOf(file));
          submit.reset();
        }}
      />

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

      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3 font-mono text-[0.6875rem] tracking-wider text-muted-foreground uppercase">
          <span className="flex items-center gap-1.5">
            <span
              aria-hidden
              className={`size-1.5 rounded-full ${isOpen ? "bg-safelight" : "bg-muted-foreground/40"}`}
            />
            {isOpen ? m.live_focus_topic() : m.live_focus_upcoming()}
          </span>
          {isOpen && current.closes_at && (
            <Countdown at={current.closes_at} queryKey={live.topicsKey}>
              {(left) =>
                left === null ? (
                  <span className="tabular-nums">{m.live_closes({ at: at(current.closes_at!) })}</span>
                ) : (
                  <span className={left < 5 * 60_000 ? "text-safelight-ink" : ""}>
                    <Time at={current.closes_at!}>{countdown(left)}</Time> {m.live_left()}
                  </span>
                )
              }
            </Countdown>
          )}
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="min-w-0 text-[1.75rem] leading-tight font-semibold tracking-tight text-balance wrap-anywhere">
            {topicName}
          </h2>
          <span
            aria-label={m.live_topic_of({ n: current.number, total })}
            className="shrink-0 font-mono text-[1.75rem] leading-none tracking-tight tabular-nums"
          >
            {pad(current.number)}
            <span className="text-muted-foreground">/{pad(total)}</span>
          </span>
        </div>
      </div>

      <div
        className={`relative w-full overflow-hidden rounded-2xl bg-card shadow-[0_1px_2px_rgb(0_0_0/0.05),0_10px_24px_-12px_rgb(0_0_0/0.09)] ring-1 ring-foreground/[0.06] [corner-shape:squircle] ${
          upcoming.length > 0 ? "aspect-[4/5]" : "min-h-96 flex-1"
        }`}
      >
        {photo ? (
          <>
            <button
              type="button"
              disabled={uploading !== null}
              onClick={openPicker}
              aria-label={m.live_replace_photo()}
              className="absolute inset-0 block transition-[scale] duration-150 ease-(--ease-snappy) active:scale-[0.985] motion-reduce:active:scale-100"
            >
              <img
                src={photo.url}
                alt={topicName}
                onLoad={(event) => {
                  const img = event.currentTarget;

                  setDimensions({ url: photo.url, width: img.naturalWidth, height: img.naturalHeight });
                }}
                className={`size-full transition-[opacity,scale] duration-250 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:scale-[0.97] ${
                  fit === "cover" ? "object-cover" : "object-contain"
                }`}
              />
            </button>
            {uploading === null && (
              <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setFit((currentFit) => (currentFit === "cover" ? "contain" : "cover"))}
                  className="flex h-8 items-center gap-1.5 rounded-full bg-black/55 px-3 font-mono text-[0.6875rem] text-white uppercase backdrop-blur-md transition-[scale,background-color] duration-150 ease-(--ease-snappy) active:scale-95 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/75"
                >
                  <IconAspectRatio aria-hidden size={14} />
                  {fit === "cover" ? m.live_focus_fill() : m.live_focus_fit()}
                </button>
                <button
                  type="button"
                  onClick={clear}
                  aria-label={m.live_roll_clear({ topic: topicName })}
                  className="flex size-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition-[scale,background-color] duration-150 ease-(--ease-snappy) active:scale-90 motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/75"
                >
                  <IconX aria-hidden size={15} stroke={2.5} />
                </button>
              </div>
            )}
            {uploading !== null && (
              <FocusUploadRing percent={uploading} label={`${topicName}: ${m.live_uploading()}`} />
            )}
          </>
        ) : (
          <button
            type="button"
            disabled={!isOpen}
            onClick={openPicker}
            className="group absolute inset-0 flex flex-col items-center justify-center gap-3 text-muted-foreground transition-[scale,background-color] duration-150 ease-(--ease-snappy) active:scale-[0.985] disabled:pointer-events-none disabled:opacity-60 motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-foreground/[0.015]"
          >
            <div aria-hidden className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
              <div className="border-r border-b border-border/60" />
              <div className="border-r border-b border-border/60" />
              <div className="border-b border-border/60" />
              <div className="border-r border-b border-border/60" />
              <div className="border-r border-b border-border/60" />
              <div className="border-b border-border/60" />
              <div className="border-r border-border/60" />
              <div className="border-r border-border/60" />
              <div />
            </div>
            <span className="relative flex size-16 items-center justify-center rounded-full border border-foreground/12 bg-muted/65 text-foreground transition-[scale,background-color,border-color] duration-150 ease-(--ease-snappy) group-active:scale-95 motion-reduce:group-active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:group-hover:border-foreground/22 [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-muted">
              {isOpen ? <IconPlus aria-hidden size={26} stroke={1.75} /> : <IconLock aria-hidden size={22} />}
            </span>
            <span className="relative text-sm font-medium text-foreground">
              {isOpen ? m.live_choose_photo() : m.live_not_open_yet()}
            </span>
          </button>
        )}
      </div>

      {/* mock: EXIF readout stands in until real EXIF extraction is wired to photo.file. */}
      <div className="flex min-h-4 items-center justify-between gap-3 px-1 font-mono text-xs text-muted-foreground tabular-nums">
        {photo ? (
          <>
            <span className="truncate transition-opacity duration-200 starting:opacity-0">f/2.0 · 1/500 · ISO 200</span>
            <span className="shrink-0 transition-opacity duration-200 starting:opacity-0">
              {photoDimensions
                ? `${aspectLabel(photoDimensions.width, photoDimensions.height)} · ${formatFileSize(photo.file.size)}`
                : formatFileSize(photo.file.size)}
            </span>
          </>
        ) : isOpen ? (
          <>
            <span className="truncate opacity-45">f/— · —s · ISO —</span>
            <span className="shrink-0 opacity-45">JPG · HEIC</span>
          </>
        ) : current.opens_at ? (
          <Countdown at={current.opens_at} queryKey={live.topicsKey}>
            {(left) => (
              <>
                <span className="truncate">
                  {left !== null ? (
                    <>
                      {m.live_opens({ at: at(current.opens_at!) })} ·{" "}
                      <Time at={current.opens_at!}>{countdown(left)}</Time>
                    </>
                  ) : (
                    m.live_opens({ at: at(current.opens_at!) })
                  )}
                </span>
                <span className="shrink-0">
                  {pad(current.number)}/{pad(total)}
                </span>
              </>
            )}
          </Countdown>
        ) : (
          <>
            <span className="truncate">{m.live_not_open_yet()}</span>
            <span className="shrink-0">
              {pad(current.number)}/{pad(total)}
            </span>
          </>
        )}
      </div>

      {upcoming.length > 0 && (
        <div className="flex flex-col gap-1 pt-2">
          <h3 className="px-1 text-sm font-medium text-muted-foreground">{m.live_up_next()}</h3>
          <TopicList topics={upcoming} live={live} />
        </div>
      )}

      {isOpen && (
        <>
          <div aria-hidden className="h-4 shrink-0" />
          <div className="sticky bottom-0 z-10 -mx-4 mt-auto flex flex-col gap-2 px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] before:pointer-events-none before:absolute before:inset-x-0 before:-top-10 before:bottom-0 before:-z-10 before:bg-muted/80 before:backdrop-blur-xl before:backdrop-saturate-150 before:[mask-image:linear-gradient(to_bottom,transparent,black_2.5rem)] sm:-mx-5 sm:px-5 [@media(prefers-reduced-transparency:reduce)]:before:bg-muted [@media(prefers-reduced-transparency:reduce)]:before:backdrop-blur-none">
            <FormError>
              {submit.error &&
                errorText(submit.error, { TopicNotOpen: m.live_not_open_anymore() }, m.live_upload_failed())}
            </FormError>
            {uploading !== null ? (
              <Button data-variant="solid" className="h-12 text-base" disabled>
                {m.live_uploading()} {Math.round(uploading)}%
              </Button>
            ) : photo ? (
              <Button data-variant="solid" className="h-12 text-base" onClick={() => void upload()}>
                {m.live_upload()}
              </Button>
            ) : (
              <Button data-variant="solid" className="h-12 text-base" onClick={openPicker}>
                {m.live_choose_photo()}
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function FocusUploadRing({ percent, label }: { percent: number; label: string }) {
  const circumference = 2 * Math.PI * 18;

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/45 text-white backdrop-blur-[2px] transition-opacity duration-200 starting:opacity-0"
    >
      <svg aria-hidden viewBox="0 0 44 44" className="size-11 -rotate-90">
        <circle cx="22" cy="22" r="18" fill="none" stroke="currentColor" strokeOpacity={0.28} strokeWidth={3} />
        <circle
          cx="22"
          cy="22"
          r="18"
          fill="none"
          stroke="currentColor"
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - percent / 100)}
          className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-150"
        />
      </svg>
      <span className="font-mono text-xs tabular-nums">{Math.round(percent)}%</span>
    </div>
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
    <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl bg-card">
      {topics.map((topic) => (
        <li key={topic.id} className="flex min-h-15 items-center gap-3 px-4 py-2.5">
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

// A picked photo: the file, kept for the real upload, and a thumbnail of it.
// delay: picked with the whole roll, the photos are dealt into their slots one after another in capture order.
type Photo = { file: File; url: string; lastModified: number; delay: number };

const photoOf = (file: File, delay = 0): Photo => ({
  file,
  url: URL.createObjectURL(file),
  lastModified: file.lastModified,
  delay,
});

// Each photo being handed in: how far it got, then whether it went.
type HandIn = Record<string, { percent: number; error?: string }>;

// A marathon's day: every topic is a slot on one roll. The participant picks all their photos at once, they fill the
// slots by capture time, a slot can be swapped or cleared, and the roll goes in together after a confirm.
function Roll({ view, live }: { view: Extract<LiveView, { state: "roll" }>; live: Live }) {
  const submit = useMutation(submitMutation(live.competition.id, live.participantId));
  const [picked, setPicked] = useState<Record<string, Photo>>({});
  // This visit's handed-in photos, so a done slot keeps its thumbnail until the page is left.
  const [handedIn, setHandedIn] = useState<Record<string, Photo>>({});
  const [handing, setHanding] = useState<HandIn | null>(null);
  const [leftOver, setLeftOver] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const pickAll = useRef<HTMLInputElement>(null);
  const pickOne = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<string | null>(null);

  const roll = rollState(view, picked);
  const urls = useRef<string[]>([]);
  urls.current = [...Object.values(picked), ...Object.values(handedIn)].map((photo) => photo.url);
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const put = (topicId: string, photo: Photo | null) => {
    setPicked(({ [topicId]: old, ...rest }) => {
      if (old) {
        URL.revokeObjectURL(old.url);
      }

      return photo ? { ...rest, [topicId]: photo } : rest;
    });
    setLeftOver(0);
    // A failed photo's error goes with it.
    setHanding((current) => {
      const { [topicId]: _, ...rest } = current ?? {};

      return Object.keys(rest).length > 0 ? rest : null;
    });
  };

  const choose = (topicId: string) => {
    setTarget(topicId);
    pickOne.current?.click();
  };

  // mock: stands in for the upload of each photo; the real one sends photo.file to storage with its own progress.
  const handIn = async () => {
    const slots = roll.handIn;

    const progress = (id: string, percent: number, error?: string) =>
      setHanding((current) => ({ ...current, [id]: { percent, error } }));

    setHanding(Object.fromEntries(slots.map(({ topic }) => [topic.id, { percent: 0 }])));

    const results = await Promise.all(
      slots.map(async ({ topic, photo }) => {
        await fakeUpload((percent) => progress(topic.id, percent));

        try {
          await submit.mutateAsync(topic.id);
        } catch (error) {
          progress(
            topic.id,
            100,
            errorText(error, { TopicNotOpen: m.live_not_open_anymore() }, m.live_upload_failed()),
          );

          return null;
        }

        return { id: topic.id, photo };
      }),
    );

    const went = results.filter((result) => result !== null);

    setHandedIn((current) => {
      const next = { ...current };

      for (const { id, photo } of went) {
        if (next[id]) {
          URL.revokeObjectURL(next[id].url);
        }

        next[id] = photo;
      }

      return next;
    });
    setPicked((current) =>
      Object.fromEntries(Object.entries(current).filter(([id]) => !went.some((w) => w.id === id))),
    );
    // Only failures stay to read.
    setHanding((current) => {
      const failed = Object.entries(current ?? {}).filter(([, state]) => state.error);

      return failed.length > 0 ? Object.fromEntries(failed) : null;
    });
  };

  const busy = handing !== null && Object.values(handing).some((state) => !state.error);
  const states = Object.values(handing ?? {});
  const sent = states.filter((state) => state.percent === 100 && !state.error).length;
  const allDone = view.done === view.total;
  const closes = live.competition.closes_at;
  const at = (iso: string) => clockTime(iso, { zone: live.competition.time_zone, locale: getLocale(), now: live.now });
  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <section className="flex flex-1 flex-col gap-3 last:-mb-8">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="min-w-0 text-[1.75rem] leading-tight font-semibold tracking-tight text-balance wrap-anywhere">
          {live.name}
        </h2>
        <span
          aria-label={m.live_roll_filled({ filled: roll.filled, total: view.total })}
          className="font-mono text-[1.75rem] leading-none tracking-tight tabular-nums"
        >
          {pad(roll.filled)}
          <span className="text-muted-foreground">/{pad(view.total)}</span>
        </span>
      </div>
      <ol aria-hidden className="flex gap-1">
        {roll.slots.map((slot) => (
          <li
            key={slot.topic.id}
            // A segment fills once its slot has a photo, picked or handed in; the rows tell those apart.
            className={`h-1 flex-1 rounded-full motion-safe:transition-colors motion-safe:duration-300 ${
              slot.kind === "done" || slot.kind === "picked" || slot.kind === "replacing"
                ? "bg-foreground"
                : "bg-foreground/10"
            }`}
          />
        ))}
      </ol>
      <p className="flex min-h-5 items-center gap-1.5 text-sm text-muted-foreground">
        {view.closed ? (
          <>
            {m.live_closed()} {m.live_you_did({ done: view.done, total: view.total })}.
          </>
        ) : allDone && roll.handIn.length === 0 ? (
          <>
            <IconCheck aria-hidden size={15} stroke={2.5} className="shrink-0 text-leaf-ink" />
            <span>
              {m.live_all_done()} · {closes ? m.live_replace_until({ at: at(closes) }) : m.live_replace_anytime()}
            </span>
          </>
        ) : (
          closes && (
            <Countdown at={closes} queryKey={live.topicsKey}>
              {(left) => (
                <>
                  <IconClock aria-hidden size={15} className="shrink-0" />
                  {left === null ? (
                    m.live_roll_hand_in_by({ at: at(closes) })
                  ) : (
                    <span>
                      <Time at={closes} className="font-medium text-foreground">
                        {countdown(left)}
                      </Time>{" "}
                      {m.live_left()}
                    </span>
                  )}
                </>
              )}
            </Countdown>
          )
        )}
      </p>
      <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl bg-card">
        {roll.slots.map((slot) => (
          <RollRow
            key={slot.topic.id}
            slot={slot}
            live={live}
            readOnly={view.closed || busy}
            // Before anything is picked every slot is empty, and that's no news; after, a gap is.
            missing={roll.filled > 0}
            shown={slot.photo ?? (slot.kind === "done" ? handedIn[slot.topic.id] : undefined)}
            handing={handing?.[slot.topic.id]}
            choose={() => choose(slot.topic.id)}
            clear={() => put(slot.topic.id, null)}
          />
        ))}
      </ul>
      <input
        ref={pickAll}
        type="file"
        multiple
        accept="image/*"
        hidden
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";

          if (files.length === 0) {
            return;
          }

          const photos = files.map(photoOf);
          const filled = fillRoll(view.topics, photos);
          const kept = new Set(Object.values(filled.picked));

          // Picking the whole roll again starts it over, and what didn't fit needs no thumbnail.
          for (const photo of [...Object.values(picked), ...photos.filter((photo) => !kept.has(photo))]) {
            URL.revokeObjectURL(photo.url);
          }

          setPicked(
            Object.fromEntries(
              Object.entries(filled.picked).map(([id, photo], index) => [id, { ...photo, delay: index * 40 }]),
            ),
          );
          setLeftOver(filled.leftOver);
        }}
      />
      <input
        ref={pickOne}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";

          if (file && target) {
            put(target, photoOf(file));
          }
        }}
      />
      {!view.closed && (roll.handIn.length > 0 || roll.missing > 0 || busy) && (
        <>
          {/* With the list scrolled to its end, the fade above the bar lands on this rather than on the last row. */}
          <div aria-hidden className="h-7 shrink-0" />
          {/* A material the roll scrolls under, fading in over the 2.5rem above the button so the rows blur away
              rather than end at a line. Frosted solid for anyone who asks for less transparency. */}
          <div className="sticky bottom-0 z-10 -mx-4 mt-auto flex flex-col gap-2 px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] before:pointer-events-none before:absolute before:inset-x-0 before:-top-10 before:bottom-0 before:-z-10 before:bg-muted/80 before:backdrop-blur-xl before:backdrop-saturate-150 before:[mask-image:linear-gradient(to_bottom,transparent,black_2.5rem)] sm:-mx-5 sm:px-5 [@media(prefers-reduced-transparency:reduce)]:before:bg-muted [@media(prefers-reduced-transparency:reduce)]:before:backdrop-blur-none">
            {leftOver > 0 && (
              <p aria-live="polite" className="text-sm text-muted-foreground">
                {m.live_roll_left_over({ count: leftOver })}
              </p>
            )}
            {busy ? (
              <Button data-variant="solid" className="h-12 text-base" disabled>
                {m.live_roll_handing_in({ done: sent, total: states.length })}
              </Button>
            ) : roll.handIn.length > 0 ? (
              <Button data-variant="solid" className="h-12 text-base" onClick={() => setConfirming(true)}>
                {m.live_roll_hand_in({ count: roll.handIn.length })}
              </Button>
            ) : (
              <Button data-variant="solid" className="h-12 text-base" onClick={() => pickAll.current?.click()}>
                <IconPhoto aria-hidden size={20} />
                {view.done > 0 ? m.live_roll_add_missing({ count: roll.missing }) : m.live_roll_choose()}
              </Button>
            )}
          </div>
        </>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        variant="solid"
        title={m.live_roll_confirm_title({ count: roll.handIn.length })}
        description={`${m.live_roll_confirm_makes({ filled: roll.filled, total: view.total })} ${
          roll.missing > 0 ? m.live_roll_confirm_missing({ count: roll.missing }) : m.live_roll_confirm_all()
        }`}
        action={m.live_roll_confirm_action()}
        cancel={m.live_cancel()}
        failure={m.live_upload_failed()}
        // The confirm only starts it: progress shows on the roll, photo by photo.
        onConfirm={async () => void handIn()}
      />
    </section>
  );
}

function RollRow({
  slot,
  live,
  readOnly,
  missing,
  shown,
  handing,
  choose,
  clear,
}: {
  slot: RollSlot<Photo>;
  live: Live;
  readOnly: boolean;
  missing: boolean;
  shown: Photo | undefined;
  handing: HandIn[string] | undefined;
  choose: () => void;
  clear: () => void;
}) {
  const { topic, kind } = slot;
  const name = topic.name ?? m.live_topic({ n: topic.number });
  const at = (iso: string) => clockTime(iso, { zone: live.competition.time_zone, locale: getLocale(), now: live.now });
  const takes = !readOnly && (kind === "empty" || kind === "picked");
  // A squircle where the browser draws one, the same rounded square elsewhere.
  const square = "size-14 rounded-xl [corner-shape:squircle]";

  // State lives in the shape: a photo, a filled tile with a check, a tile with a + to tap, or an outline that waits.
  const tile = shown ? (
    <img
      src={shown.url}
      alt=""
      style={{ transitionDelay: `${shown.delay}ms` }}
      className={`${square} object-cover transition-[opacity,scale] duration-300 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:scale-90`}
    />
  ) : kind === "done" ? (
    <span className={`${square} flex items-center justify-center bg-muted text-muted-foreground`}>
      <IconCheck aria-hidden size={22} stroke={2.25} />
    </span>
  ) : kind === "empty" && !readOnly ? (
    <span
      className={`${square} flex items-center justify-center bg-muted ${missing ? "text-foreground" : "text-muted-foreground"}`}
    >
      <IconPlus aria-hidden size={22} stroke={2.25} />
    </span>
  ) : (
    <span className={`${square} block border border-border`} />
  );

  const detail =
    handing?.error ??
    (handing
      ? handing.percent === 100
        ? m.live_uploaded()
        : m.live_uploading()
      : kind === "empty"
        ? missing && m.live_roll_no_photo()
        : kind === "replacing"
          ? m.live_roll_replacing()
          : kind === "missed"
            ? m.live_missed()
            : kind === "locked"
              ? topic.opens_at
                ? m.live_opens({ at: at(topic.opens_at) })
                : m.live_not_open_yet()
              : null);

  return (
    <li className="flex min-h-19 items-center gap-3 px-3 py-2.5">
      <div className="relative shrink-0">
        {takes ? (
          <button
            type="button"
            onClick={choose}
            aria-label={kind === "empty" ? m.live_roll_add({ topic: name }) : m.live_roll_swap({ topic: name })}
            className="block rounded-xl transition-[scale] duration-100 ease-out active:scale-[0.94] motion-reduce:active:scale-100"
          >
            {tile}
          </button>
        ) : (
          tile
        )}
        {handing && !handing.error && <UploadRing percent={handing.percent} label={`${name}: ${detail}`} />}
        {!readOnly && slot.photo && (
          // In the photo's corner, as on a removable attachment; the hit area reaches past the 20px badge.
          <button
            type="button"
            onClick={clear}
            aria-label={m.live_roll_clear({ topic: name })}
            className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm before:absolute before:-inset-2.5 active:scale-90 motion-reduce:active:scale-100"
          >
            <IconX aria-hidden size={12} stroke={3} />
          </button>
        )}
      </div>
      <span className="w-6 shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
        {String(topic.number).padStart(2, "0")}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span
          className={`font-medium wrap-anywhere ${kind === "locked" || kind === "missed" ? "text-muted-foreground" : ""}`}
        >
          {name}
        </span>
        {detail && (
          <span className={`text-sm ${handing?.error ? "text-safelight-ink" : "text-muted-foreground"}`}>{detail}</span>
        )}
      </div>
      {kind === "picked" && (
        // The capture time the photos were ordered by, in the column it was sorted on.
        <time className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
          {shotAt(new Date(slot.photo.lastModified), {
            zone: live.competition.time_zone,
            locale: getLocale(),
            now: live.now,
          })}
        </time>
      )}
      {!readOnly && kind === "done" && replaceable(topic, live.now) && (
        <Button data-variant="ghost" className="h-10 shrink-0 text-muted-foreground" onClick={choose}>
          {m.live_replace()}
        </Button>
      )}
    </li>
  );
}

// Progress on the photo itself: the thumbnail dims under a ring that fills, then a check once it's in.
function UploadRing({ percent, label }: { percent: number; label: string }) {
  const circumference = 2 * Math.PI * 10;

  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/40 text-white [corner-shape:squircle]"
    >
      {percent === 100 ? (
        <IconCheck aria-hidden size={22} stroke={3} className="transition-opacity duration-200 starting:opacity-0" />
      ) : (
        <svg aria-hidden viewBox="0 0 24 24" className="size-6 -rotate-90">
          <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeOpacity={0.3} strokeWidth={2.5} />
          <circle
            cx="12"
            cy="12"
            r="10"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - percent / 100)}
            className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-150"
          />
        </svg>
      )}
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
    <Sheet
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
      title={topic.status === "done" ? m.live_replace_photo() : m.live_upload()}
      description={`${m.live_topic({ n: topic.number })}${topic.name ? ` · ${topic.name}` : ""}`}
    >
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
    </Sheet>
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
