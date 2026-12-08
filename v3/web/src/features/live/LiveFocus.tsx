import { IconAspectRatio, IconCheck, IconChevronDown, IconLock, IconPhoto, IconPlus, IconX } from "@tabler/icons-react";
import { type QueryKey, useMutation } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { DrawerClose } from "@ui-sdk/react/drawer";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { errorText } from "@/api/client.ts";
import { type LiveCompetition, submitMutation } from "@/api/live.ts";
import { FormError } from "@/components/FormError.tsx";
import { Sheet } from "@/components/Sheet.tsx";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { Countdown, Time } from "./LiveCountdown.tsx";
import {
  aspectLabel,
  clockTime,
  countdown,
  formatFileSize,
  type LiveView,
  type NumberedTopic,
  replaceable,
} from "./LivePage.logic.ts";

// What the page needs to act on a topic: the event, the query to refetch, and the way to open the upload sheet.
export type Live = {
  competition: LiveCompetition;
  participantId: string;
  // What the participant is called on their roll: their name, or the email for someone who has none.
  name: string;
  topicsKey: QueryKey;
  now: Date;
  upload: (topic: NumberedTopic) => void;
};

// A picked photo: the file, kept for the real upload, and a thumbnail of it.
// delay: picked with the whole roll, the photos are dealt into their slots one after another in capture order.
export type Photo = { file: File; url: string; lastModified: number; delay: number };

export const photoOf = (file: File, delay = 0): Photo => ({
  file,
  url: URL.createObjectURL(file),
  lastModified: file.lastModified,
  delay,
});

// mock: stands in for the upload. It reports a short made-up progress; the real upload to storage replaces it.
export const fakeUpload = (onProgress: (percent: number) => void) =>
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

// One topic at a time: a 4:5 viewfinder for picking and previewing a photo, with the action anchored at the bottom.
export function Focus({ view, live }: { view: Extract<LiveView, { state: "focus" }>; live: Live }) {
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
        className={`relative w-full overflow-hidden rounded-2xl [corner-shape:squircle] ${
          photo
            ? "bg-card shadow-[0_1px_2px_rgb(0_0_0/0.05),0_10px_24px_-12px_rgb(0_0_0/0.09)] ring-1 ring-foreground/[0.06]"
            : "grain-card"
        } ${upcoming.length > 0 ? "aspect-[4/5]" : "min-h-96 flex-1"}`}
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
              <div className="border-r border-b border-border/60" />
              <div className="border-r border-b border-border/60" />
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
    <Progress
      aria-label={label}
      value={Math.round(percent)}
      className="absolute inset-0 flex min-w-0 flex-col items-center justify-center gap-2 bg-black/45 text-white backdrop-blur-[2px] transition-opacity duration-200 starting:opacity-0"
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
    </Progress>
  );
}

function TopicList({ topics, live }: { topics: NumberedTopic[]; live: Live }) {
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

    return null;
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
          {replaceable(topic, live.now) && (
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

type Upload =
  | { step: "pick" }
  | { step: "uploading"; file: string; percent: number }
  | { step: "uploaded"; file: string };

export function UploadSheet({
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
