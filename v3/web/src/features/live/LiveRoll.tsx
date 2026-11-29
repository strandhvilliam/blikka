import { IconCheck, IconClock, IconPhoto, IconPlus, IconX } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Progress } from "@ui-sdk/react/progress";
import { useEffect, useRef, useState } from "react";
import { errorText } from "@/api/client.ts";
import { submitMutation } from "@/api/live.ts";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { Countdown, Time } from "./LiveCountdown.tsx";
import { fakeUpload, type Live, type Photo, photoOf } from "./LiveFocus.tsx";
import {
  clockTime,
  countdown,
  fillRoll,
  type LiveView,
  replaceable,
  type RollSlot,
  rollState,
  shotAt,
} from "./LivePage.logic.ts";

// Each photo being handed in: how far it got, then whether it went.
type HandIn = Record<string, { percent: number; error?: string }>;

// A marathon's day: every topic is a slot on one roll. The participant picks all their photos at once, they fill the
// slots by capture time, a slot can be swapped or cleared, and the roll goes in together after a confirm.
export function Roll({ view, live }: { view: Extract<LiveView, { state: "roll" }>; live: Live }) {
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
