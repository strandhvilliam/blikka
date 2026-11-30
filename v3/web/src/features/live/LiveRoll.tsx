import {
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconInfoCircle,
  IconMaximize,
  IconPlus,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { DrawerClose } from "@ui-sdk/react/drawer";
import { Progress } from "@ui-sdk/react/progress";
import { toast } from "@ui-sdk/react/toast";
import { useEffect, useRef, useState } from "react";
import { errorText } from "@/api/client.ts";
import { submitMutation } from "@/api/live.ts";
import { Sheet } from "@/components/Sheet.tsx";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { Countdown, Time } from "./LiveCountdown.tsx";
import { fakeUpload, type Live, type Photo, photoOf } from "./LiveFocus.tsx";
import {
  clockTime,
  countdown,
  fillRoll,
  formatFileSize,
  type LiveView,
  type RollSlot,
  rollState,
  shotAt,
} from "./LivePage.logic.ts";

// Each photo being handed in: how far it got, then whether it went.
type HandIn = Record<string, { percent: number; error?: string }>;

type RollItem = {
  slot: RollSlot<Photo>;
  shown: Photo | undefined;
  handing: HandIn[string] | undefined;
};

type RollExif = {
  camera: string;
  lens: string;
  focal: string;
  aperture: string;
  shutter: string;
  iso: string;
  capturedTime: string;
  capturedFull: string;
  dimensions: string;
  size: string;
  filename: string;
};

const pick = <T,>(items: ReadonlyArray<T>, seed: number): T =>
  // SAFETY: modulo bounds index into a non-empty constant array.
  items[seed % items.length] as T;

const hash = (text: string) => [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);

// mock: deterministic stand-in EXIF until uploads read EXIF headers directly from the file.
function mockExifFor(item: RollItem, live: Live): RollExif {
  const seed = hash(`${item.slot.topic.id}:${item.shown?.file.name ?? "photo"}`);
  const participantSeed = hash(live.participantId);

  const camera = pick(
    ["Fujifilm X-T5", "Ricoh GR III", "Sony A7 IV", "iPhone 15 Pro", "Canon EOS R6"],
    participantSeed,
  );

  const lens = pick(
    ["XF 23mm f/2 R WR", "GR 18.3mm f/2.8", "FE 35mm f/1.8", "Main 24mm f/1.78", "RF 50mm f/1.8 STM"],
    participantSeed,
  );

  const focal = `${pick([23, 24, 28, 35, 50, 85], seed >>> 3)}mm`;
  const aperture = `f/${pick(["1.8", "2", "2.8", "4", "5.6", "8"], seed >>> 6)}`;
  const shutter = `${pick(["1/60", "1/125", "1/250", "1/500", "1/1000"], seed >>> 9)}s`;
  const iso = `ISO ${pick([100, 200, 400, 800, 1600], seed >>> 12)}`;
  const capturedDate = item.shown ? new Date(item.shown.lastModified) : live.now;

  const capturedTime = shotAt(capturedDate, {
    zone: live.competition.time_zone,
    locale: getLocale(),
    now: live.now,
  });

  const capturedFull = new Intl.DateTimeFormat(getLocale(), {
    timeZone: live.competition.time_zone,
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(capturedDate);

  const dimensions = pick(["6240 × 4160", "4032 × 3024", "6000 × 4000", "5472 × 3648"], seed >>> 15);
  const size = item.shown ? formatFileSize(item.shown.file.size) : "6.4 MB";
  const filename = item.shown?.file.name ?? `IMG_${String(1040 + item.slot.topic.number)}.JPG`;

  return { camera, lens, focal, aperture, shutter, iso, capturedTime, capturedFull, dimensions, size, filename };
}

function canRemove(slot: RollSlot<Photo>, readOnly: boolean) {
  return !readOnly && slot.photo !== null;
}

// A marathon's day: every topic is a slot on one roll. The participant picks all their photos at once, they fill the
// slots by capture time, a slot can be inspected, swapped, or cleared, and the roll goes in together after a confirm.
export function Roll({ view, live }: { view: Extract<LiveView, { state: "roll" }>; live: Live }) {
  const submit = useMutation(submitMutation(live.competition.id, live.participantId));
  const [picked, setPicked] = useState<Record<string, Photo>>({});
  // This visit's handed-in photos, so a done slot keeps its thumbnail until the page is left.
  const [handedIn, setHandedIn] = useState<Record<string, Photo>>({});
  const [handing, setHanding] = useState<HandIn | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [inspectingId, setInspectingId] = useState<string | null>(null);
  const pickAll = useRef<HTMLInputElement>(null);
  const pickStart = useRef<string | null>(null);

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

    if (!photo) {
      setExpandedId((current) => (current === topicId ? null : current));
    }

    // A failed photo's error goes with it.
    setHanding((current) => {
      const { [topicId]: _, ...rest } = current ?? {};

      return Object.keys(rest).length > 0 ? rest : null;
    });
  };

  const chooseMany = (startAt: string | null = null) => {
    pickStart.current = startAt;
    pickAll.current?.click();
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

          return { id: topic.id, photo, ok: true as const };
        } catch (error) {
          progress(topic.id, 0, errorText(error, { TopicNotOpen: m.live_not_open_anymore() }, m.live_upload_failed()));

          return { id: topic.id, photo, ok: false as const };
        }
      }),
    );

    const succeeded = results.filter((result) => result.ok);
    const failed = new Set(results.filter((result) => !result.ok).map((result) => result.id));

    if (succeeded.length > 0) {
      setHandedIn((current) => ({
        ...current,
        ...Object.fromEntries(succeeded.map((result) => [result.id, result.photo])),
      }));
      setPicked((current) =>
        Object.fromEntries(Object.entries(current).filter(([id]) => !succeeded.some((result) => result.id === id))),
      );
    }

    setHanding((current) => {
      const left = Object.entries(current ?? {}).filter(([id]) => failed.has(id));

      return left.length > 0 ? Object.fromEntries(left) : null;
    });
  };

  const busy = handing !== null && Object.values(handing).some((state) => !state.error);
  const states = Object.values(handing ?? {});
  const sent = states.filter((state) => state.percent === 100 && !state.error).length;
  const allDone = view.done === view.total;
  const closes = live.competition.closes_at;
  const at = (iso: string) => clockTime(iso, { zone: live.competition.time_zone, locale: getLocale(), now: live.now });
  const pad = (n: number) => String(n).padStart(2, "0");
  const readOnly = view.closed || busy;
  const missing = roll.filled > 0;
  const ready = !view.closed && !busy && roll.missing === 0 && roll.handIn.length > 0;
  const full = roll.missing === 0 && roll.filled === view.total && view.total > 0;

  const items: ReadonlyArray<RollItem> = roll.slots.map((slot) => ({
    slot,
    shown: slot.photo ?? (slot.kind === "done" ? handedIn[slot.topic.id] : undefined),
    handing: handing?.[slot.topic.id],
  }));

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
                ? full
                  ? "bg-leaf"
                  : "bg-foreground"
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
              {m.live_all_done()} · {m.live_finished_all_body({ total: view.total })}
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
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <RollCard
            key={item.slot.topic.id}
            item={item}
            live={live}
            readOnly={readOnly}
            // Before anything is picked every slot is empty, and that's no news; after, a gap is.
            missing={missing}
            expanded={expandedId === item.slot.topic.id}
            onToggle={() => setExpandedId((current) => (current === item.slot.topic.id ? null : item.slot.topic.id))}
            onInspect={() => setInspectingId(item.slot.topic.id)}
            onChoose={() => chooseMany(item.slot.topic.id)}
            onClear={() => put(item.slot.topic.id, null)}
          />
        ))}
      </ul>
      <RollLightbox
        items={items}
        inspectingId={inspectingId}
        live={live}
        readOnly={readOnly}
        onSelect={setInspectingId}
        onClose={() => setInspectingId(null)}
        onClear={(id) => put(id, null)}
      />
      <input
        ref={pickAll}
        type="file"
        multiple
        accept="image/*"
        hidden
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          const startAt = pickStart.current;
          pickStart.current = null;

          if (files.length === 0) {
            return;
          }

          const photos = files.map((file) => photoOf(file));
          const filled = fillRoll(view.topics, photos, { existing: picked, startAt: startAt ?? undefined });
          const kept = new Set(Object.values(filled.picked));

          // What didn't fit needs no thumbnail.
          for (const photo of photos) {
            if (!kept.has(photo)) {
              URL.revokeObjectURL(photo.url);
            }
          }

          const added = Object.fromEntries(
            Object.entries(filled.picked).map(([id, photo], index) => [id, { ...photo, delay: index * 40 }]),
          );

          setPicked((current) => ({ ...current, ...added }));

          if (filled.leftOver > 0) {
            toast(m.live_roll_left_over({ count: filled.leftOver }));
          }

          setHanding((current) => {
            if (!current) {
              return null;
            }

            const rest = Object.fromEntries(Object.entries(current).filter(([id]) => !(id in added)));

            return Object.keys(rest).length > 0 ? rest : null;
          });
        }}
      />
      {!view.closed && (roll.handIn.length > 0 || roll.missing > 0 || busy) && (
        <>
          {/* With the list scrolled to its end, the fade above the bar lands on this rather than on the last row. */}
          <div aria-hidden className="h-7 shrink-0" />
          {/* A material the roll scrolls under, fading in over the 2.5rem above the button so the rows blur away
              rather than end at a line. Frosted solid for anyone who asks for less transparency. */}
          <div className="sticky bottom-0 z-10 -mx-4 mt-auto flex flex-col gap-2 px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] before:pointer-events-none before:absolute before:inset-x-0 before:-top-10 before:bottom-0 before:-z-10 before:bg-muted/80 before:backdrop-blur-xl before:backdrop-saturate-150 before:[mask-image:linear-gradient(to_bottom,transparent,black_2.5rem)] sm:-mx-5 sm:px-5 [@media(prefers-reduced-transparency:reduce)]:before:bg-muted [@media(prefers-reduced-transparency:reduce)]:before:backdrop-blur-none">
            {ready && (
              <p
                aria-live="polite"
                className="flex items-center justify-center gap-1.5 text-sm font-medium text-leaf-ink transition-opacity duration-200 starting:opacity-0"
              >
                <IconCheck aria-hidden size={15} stroke={2.5} className="shrink-0" />
                {m.live_roll_ready({ count: view.total })}
              </p>
            )}
            {busy ? (
              <Button data-variant="solid" className="h-12 text-base" disabled>
                {m.live_roll_handing_in({ done: sent, total: states.length })}
              </Button>
            ) : roll.missing > 0 ? (
              <Button className="h-12 text-base font-medium [--button-bg:var(--ui-card)]" onClick={() => chooseMany()}>
                {roll.filled > 0
                  ? m.live_roll_add_missing({ count: roll.missing })
                  : m.live_roll_choose({ count: roll.missing })}
              </Button>
            ) : (
              <Button data-variant="solid" className="h-12 text-base" onClick={() => setConfirming(true)}>
                {m.live_roll_hand_in({ count: roll.handIn.length })}
              </Button>
            )}
          </div>
        </>
      )}
      <Sheet
        open={confirming}
        onOpenChange={setConfirming}
        title={m.live_roll_confirm_title({ count: roll.handIn.length })}
        description={m.live_roll_confirm_all()}
      >
        <div className="grid grid-cols-2 gap-3">
          <DrawerClose className="h-12 rounded-full bg-transparent text-base">{m.live_cancel()}</DrawerClose>
          <Button
            data-variant="solid"
            data-agent-confirm={m.live_roll_confirm_all()}
            className="h-12 rounded-full text-base"
            onClick={() => {
              setConfirming(false);
              void handIn();
            }}
          >
            {m.live_roll_confirm_action()}
          </Button>
        </div>
      </Sheet>
    </section>
  );
}

function RollCard({
  item,
  live,
  readOnly,
  missing,
  expanded,
  onToggle,
  onInspect,
  onChoose,
  onClear,
}: {
  item: RollItem;
  live: Live;
  readOnly: boolean;
  missing: boolean;
  expanded: boolean;
  onToggle: () => void;
  onInspect: () => void;
  onChoose: () => void;
  onClear: () => void;
}) {
  const { slot, shown, handing } = item;
  const { topic, kind } = slot;
  const name = topic.name ?? m.live_topic({ n: topic.number });
  const at = (iso: string) => clockTime(iso, { zone: live.competition.time_zone, locale: getLocale(), now: live.now });
  const exif = shown ? mockExifFor(item, live) : null;
  const removable = canRemove(slot, readOnly);
  const isOpen = expanded && Boolean(shown);
  // A squircle where the browser draws one, the same rounded square elsewhere.
  const square = "size-14 rounded-xl [corner-shape:squircle]";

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
    <li className="overflow-hidden rounded-xl bg-card">
      <div className="flex min-h-18 items-center gap-3 px-3 py-2.5">
        <div className="relative shrink-0">
          {shown ? (
            <button
              type="button"
              onClick={onInspect}
              aria-label={m.live_roll_inspect({ topic: name })}
              className={`block overflow-hidden transition-[scale] duration-100 ease-out active:scale-[0.94] motion-reduce:active:scale-100 ${square}`}
            >
              <img
                src={shown.url}
                alt=""
                style={{ transitionDelay: `${shown.delay}ms` }}
                className="size-full object-cover transition-[opacity,scale] duration-300 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:scale-90"
              />
            </button>
          ) : kind === "done" ? (
            <span className={`${square} flex items-center justify-center bg-muted text-muted-foreground`}>
              <IconCheck aria-hidden size={22} stroke={2.25} />
            </span>
          ) : kind === "empty" && !readOnly ? (
            <button
              type="button"
              onClick={onChoose}
              aria-label={m.live_roll_add({ topic: name })}
              className={`${square} flex items-center justify-center bg-muted transition-[scale] duration-100 ease-out active:scale-[0.94] motion-reduce:active:scale-100 ${missing ? "text-foreground" : "text-muted-foreground"}`}
            >
              <IconPlus aria-hidden size={22} stroke={2.25} />
            </button>
          ) : (
            <span className={`${square} block border border-border`} />
          )}
          {handing && !handing.error && <UploadRing percent={handing.percent} label={`${name}: ${detail}`} />}
        </div>

        <button
          type="button"
          disabled={!shown && !(kind === "empty" && !readOnly)}
          aria-expanded={shown ? isOpen : undefined}
          onClick={() => {
            if (shown) {
              onToggle();
            } else if (kind === "empty" && !readOnly) {
              onChoose();
            }
          }}
          className="flex min-w-0 flex-1 items-center gap-3 text-start"
        >
          <div className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2.5 gap-y-0.5">
            <span className="font-mono text-[0.9375rem] leading-none text-muted-foreground tabular-nums">
              {String(topic.number).padStart(2, "0")}
            </span>
            <span
              className={`font-medium wrap-anywhere ${kind === "locked" || kind === "missed" ? "text-muted-foreground" : ""}`}
            >
              {name}
            </span>
            {detail ? (
              <span
                className={`col-start-2 text-sm ${handing?.error ? "text-safelight-ink" : "text-muted-foreground"}`}
              >
                {detail}
              </span>
            ) : (
              exif && (
                <time className="col-start-2 font-mono text-xs text-muted-foreground tabular-nums">
                  {exif.capturedTime}
                </time>
              )
            )}
          </div>
          {shown && (
            <IconChevronDown
              aria-hidden
              size={16}
              className={`shrink-0 text-muted-foreground transition-transform duration-150 ${isOpen ? "rotate-180" : ""}`}
            />
          )}
        </button>
      </div>

      {isOpen && exif && (
        <div className="flex flex-col gap-3 border-t border-border bg-muted/35 px-3 py-3">
          <ExifGrid exif={exif} />
          <div className="flex items-center gap-2 border-t border-border/70 pt-2.5">
            <button
              type="button"
              onClick={onInspect}
              aria-label={m.live_roll_fullscreen()}
              className="flex size-8 items-center justify-center rounded-full bg-card ring-1 ring-border transition-[scale,background-color] duration-100 ease-out hover:bg-muted active:scale-95 motion-reduce:active:scale-100"
            >
              <IconMaximize aria-hidden size={15} />
            </button>
            {removable && (
              <button
                type="button"
                onClick={onClear}
                aria-label={m.live_roll_clear({ topic: name })}
                className="ms-auto flex size-8 items-center justify-center rounded-full bg-card text-safelight-ink ring-1 ring-border transition-[scale,background-color] duration-100 ease-out hover:bg-muted active:scale-95 motion-reduce:active:scale-100"
              >
                <IconTrash aria-hidden size={15} />
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

function RollLightbox({
  items,
  inspectingId,
  live,
  readOnly,
  onSelect,
  onClose,
  onClear,
}: {
  items: ReadonlyArray<RollItem>;
  inspectingId: string | null;
  live: Live;
  readOnly: boolean;
  onSelect: (topicId: string) => void;
  onClose: () => void;
  onClear: (topicId: string) => void;
}) {
  const [showExif, setShowExif] = useState(false);
  const viewable = items.filter((entry) => entry.shown !== undefined);
  const currentIndex = inspectingId ? viewable.findIndex((entry) => entry.slot.topic.id === inspectingId) : -1;
  const current = currentIndex >= 0 ? (viewable[currentIndex] ?? null) : null;
  const prev = currentIndex > 0 ? (viewable[currentIndex - 1] ?? null) : null;
  const next = currentIndex >= 0 && currentIndex < viewable.length - 1 ? (viewable[currentIndex + 1] ?? null) : null;
  const exif = current ? mockExifFor(current, live) : null;
  const name = current ? (current.slot.topic.name ?? m.live_topic({ n: current.slot.topic.number })) : "";

  useEffect(() => {
    if (!current) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" && prev) {
        event.preventDefault();
        onSelect(prev.slot.topic.id);
      } else if (event.key === "ArrowRight" && next) {
        event.preventDefault();
        onSelect(next.slot.topic.id);
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [current, prev, next, onSelect]);

  return (
    <Dialog
      open={current !== null}
      onOpenChange={(open) => {
        if (!open) {
          setShowExif(false);
          onClose();
        }
      }}
    >
      <DialogBackdrop className="bg-black!" />
      <DialogContent className="fixed! inset-0! m-0! flex h-dvh! max-h-none! w-screen! max-w-none! flex-col rounded-none! border-0! bg-black! p-0! text-white shadow-none!">
        {current && current.shown && exif && (
          <>
            <header className="flex items-center justify-between gap-3 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
              <div className="min-w-0">
                <DialogTitle className="truncate text-sm font-semibold text-white">
                  <span className="me-2 font-mono text-white/60 tabular-nums">
                    {String(current.slot.topic.number).padStart(2, "0")}
                  </span>
                  {name}
                </DialogTitle>
                <p className="truncate font-mono text-xs text-white/60 tabular-nums">
                  {exif.capturedTime} · {exif.focal} · {exif.aperture} · {exif.shutter} · {exif.iso}
                </p>
              </div>
              <DialogClose
                aria-label={m.live_close()}
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
              >
                <IconX aria-hidden size={18} />
              </DialogClose>
            </header>

            <div className="relative flex min-h-0 flex-1 items-center justify-center px-3">
              <img src={current.shown.url} alt={name} className="max-h-full max-w-full object-contain select-none" />
              {prev && (
                <button
                  type="button"
                  aria-label={m.live_roll_prev_photo()}
                  onClick={() => onSelect(prev.slot.topic.id)}
                  className="absolute left-3 flex size-10 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition-colors hover:bg-black/80"
                >
                  <IconChevronLeft aria-hidden size={20} />
                </button>
              )}
              {next && (
                <button
                  type="button"
                  aria-label={m.live_roll_next_photo()}
                  onClick={() => onSelect(next.slot.topic.id)}
                  className="absolute right-3 flex size-10 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition-colors hover:bg-black/80"
                >
                  <IconChevronRight aria-hidden size={20} />
                </button>
              )}
            </div>

            {showExif && (
              <div className="mx-auto w-full max-w-md border-t border-white/15 bg-white/5 px-4 py-4">
                <ExifGrid exif={exif} dark />
              </div>
            )}

            <footer className="mx-auto flex w-full max-w-md items-center justify-between gap-2 px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <Button
                data-variant="ghost"
                onClick={() => setShowExif((open) => !open)}
                className={`h-9 rounded-full px-3 text-xs ${showExif ? "bg-white text-black" : "bg-white/10 text-white hover:bg-white/20"}`}
              >
                <IconInfoCircle aria-hidden size={15} />
                {m.live_roll_exif()}
              </Button>
              {canRemove(current.slot, readOnly) && (
                <Button
                  data-variant="ghost"
                  onClick={() => {
                    const id = current.slot.topic.id;
                    const fallback = next ?? prev;

                    if (fallback) {
                      onSelect(fallback.slot.topic.id);
                    } else {
                      onClose();
                    }

                    onClear(id);
                  }}
                  className="h-9 rounded-full bg-red-500/20 px-3 text-xs text-red-200 hover:bg-red-500/30"
                >
                  <IconTrash aria-hidden size={15} />
                  {m.live_roll_remove()}
                </Button>
              )}
            </footer>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ExifGrid({ exif, dark = false }: { exif: RollExif; dark?: boolean }) {
  const rows = [
    [m.live_roll_exif_camera(), exif.camera],
    [m.live_roll_exif_lens(), exif.lens],
    [m.live_roll_exif_focal(), exif.focal],
    [m.live_roll_exif_aperture(), exif.aperture],
    [m.live_roll_exif_shutter(), exif.shutter],
    [m.live_roll_exif_iso(), exif.iso],
    [m.live_roll_exif_captured(), exif.capturedFull],
    [m.live_roll_exif_resolution(), exif.dimensions],
    [m.live_roll_exif_size(), exif.size],
    [m.live_roll_exif_file(), exif.filename],
  ] as const;

  return (
    <dl className={`grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs ${dark ? "text-white" : ""}`}>
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className={dark ? "text-white/55" : "text-muted-foreground"}>{label}</dt>
          <dd className="truncate font-mono font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// Progress on the photo itself: the thumbnail dims under a ring that fills, then a check once it's in.
function UploadRing({ percent, label }: { percent: number; label: string }) {
  const circumference = 2 * Math.PI * 10;

  return (
    <Progress
      aria-label={label}
      value={Math.round(percent)}
      className="absolute inset-0 flex min-w-0 items-center justify-center rounded-xl bg-black/40 text-white [corner-shape:squircle]"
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
    </Progress>
  );
}
