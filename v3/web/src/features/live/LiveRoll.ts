import * as Effect from "effect/Effect";
import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import { type ApiError, errorText, trustedJson } from "@/api/client.ts";
import type { LiveCompetition } from "@/api/live.ts";
import { UploadBatch, UploadEvent } from "@/api/uploads.ts";
import {
  IconCheck,
  IconChevronDown,
  IconClock,
  IconMaximize,
  IconPlus,
  IconTrash,
  IconUpload,
} from "@/components/icons.ts";
import { SheetView } from "@/components/Sheet.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { toastInfo } from "@/components/ui/toast.ts";
import { type ClientPhotoExif, readPhotoExif } from "@/lib/exif.ts";
import { generateThumbnails, type ThumbnailJob } from "@/lib/thumbnails.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { countdownLeft, countdownSubscription, Time } from "./LiveCountdown.ts";
import { uploadFailureText } from "./LiveFocus.ts";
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
import { ExifGrid, RollLightbox, type RollLightboxEntry, type RollLightboxExif } from "./RollLightbox.ts";

// A picked roll photo: original file kept for upload and lightbox, plus a lazily generated small thumbnail URL.
type RollPhoto = {
  readonly id: string;
  readonly file: File;
  readonly thumbUrl: string | null;
  readonly lastModified: number;
  readonly exif: ClientPhotoExif | null;
};

type ThumbnailTask = {
  readonly topicId: string;
  readonly photoId: string;
  readonly file: File;
  readonly width: number | null;
  readonly height: number | null;
};

type HandInEntry = {
  readonly percent: number;
  readonly error?: string | undefined;
};

type HandIn = Readonly<Record<string, HandInEntry>>;

type RollItem = {
  readonly slot: RollSlot<RollPhoto>;
  readonly shown: RollPhoto | undefined;
  readonly handing: HandInEntry | undefined;
};

const rollExifFor = (
  item: RollItem,
  opts: { readonly competition: LiveCompetition; readonly participantId: string; readonly now: Date },
): RollLightboxExif => {
  const exif = item.shown?.exif ?? null;
  const capturedMs = exif?.capturedAt ?? item.shown?.lastModified ?? opts.now.getTime();
  const capturedDate = new Date(capturedMs);

  const capturedTime = shotAt(capturedDate, {
    zone: opts.competition.time_zone,
    locale: getLocale(),
    now: opts.now,
  });

  const capturedFull = new Intl.DateTimeFormat(getLocale(), {
    timeZone: opts.competition.time_zone,
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(capturedDate);

  const focalValue = exif?.focalLength35mm ?? exif?.focalLength;

  return {
    camera: exif?.camera ?? "—",
    lens: exif?.lens ?? "—",
    focal: focalValue !== null && focalValue !== undefined ? `${focalValue}mm` : "—",
    aperture: exif?.aperture !== null && exif?.aperture !== undefined ? `f/${exif.aperture}` : "—",
    shutter: exif?.shutterSpeed ? `${exif.shutterSpeed}s` : "—",
    iso: exif?.iso !== null && exif?.iso !== undefined ? `ISO ${exif.iso}` : "—",
    capturedTime,
    capturedFull,
    dimensions:
      exif?.width !== null && exif?.width !== undefined && exif?.height !== null && exif?.height !== undefined
        ? `${exif.width} × ${exif.height}`
        : "—",
    size: item.shown ? formatFileSize(item.shown.file.size) : "—",
    filename: item.shown?.file.name ?? "—",
  };
};

const canRemove = (slot: RollSlot<RollPhoto>, readOnly: boolean) => !readOnly && slot.photo !== null;

const RollPickAllRef = Html.ref("RollPickAll", "input");

const RevokeUrlsCommand = Command.make("RollRevokeUrls", { args: { urls: Schema.Array(Schema.String) } }, ({ urls }) =>
  Effect.sync(() => {
    for (const url of urls) {
      URL.revokeObjectURL(url);
    }

    return Component.noop;
  }),
);

const RevokeRollUrlsOnUnmount = Mount.make(
  "RollRevokeUrlsOnUnmount",
  { args: { urls: Schema.Array(Schema.String) } },
  (_node: HTMLElement, initialArgs, changes) => {
    let latestUrls: ReadonlyArray<string> = initialArgs.urls;

    return Effect.scoped(
      Effect.gen(function* () {
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            for (const url of latestUrls) {
              URL.revokeObjectURL(url);
            }
          }),
        );

        yield* Stream.runForEach(changes, ({ urls }) =>
          Effect.sync(() => {
            latestUrls = urls;
          }),
        );
      }),
    ).pipe(Effect.as(Component.noop));
  },
);

const RollMessage = UiSchema.TaggedEnum({
  RequestedChooseMany: { startAt: Schema.NullOr(Schema.String) },
  PickedFiles: { files: Schema.Array(Schema.instanceOf(File)) },
  PhotosReady: {
    startAt: Schema.NullOr(Schema.String),
    entries: trustedJson<ReadonlyArray<{ readonly file: File; readonly exif: ClientPhotoExif | null }>>(),
  },
  ThumbnailReady: {
    topicId: Schema.String,
    photoId: Schema.String,
    url: Schema.String,
  },
  ClearedSlot: { topicId: Schema.String },
  ToggledExpanded: { topicId: Schema.String },
  SelectedInspect: { topicId: Schema.NullOr(Schema.String) },
  SetConfirming: { open: Schema.Boolean },
  ConfirmedHandIn: {},
  UploadEventReceived: { event: UploadEvent },
  UploadFailed: { error: trustedJson<ApiError>() },
  CountdownTicked: { nowMs: Schema.Number },
  CountdownDue: {},
});

const EXIF_READ_CONCURRENCY = 4;

const ReadPickedExif = Command.make(
  "RollReadPickedExif",
  { args: { startAt: Schema.NullOr(Schema.String), files: Schema.Array(Schema.instanceOf(File)) } },
  ({ startAt, files }) =>
    Effect.forEach(files, (file) => readPhotoExif(file).pipe(Effect.map((exif) => ({ file, exif }))), {
      concurrency: EXIF_READ_CONCURRENCY,
    }).pipe(Effect.map((entries) => RollMessage.PhotosReady({ startAt, entries }))),
);

const GenerateRollThumbnails = Command.make(
  "RollGenerateThumbnails",
  {
    stream: true,
    mode: "queue",
    args: { items: trustedJson<ReadonlyArray<ThumbnailTask>>() },
  },
  ({ items }) => {
    const topicByPhotoId = new Map(items.map((item) => [item.photoId, item.topicId]));

    const jobs: ReadonlyArray<ThumbnailJob> = items.map((item) => ({
      id: item.photoId,
      file: item.file,
      width: item.width,
      height: item.height,
    }));

    return generateThumbnails(jobs).pipe(
      Stream.map(({ id, url }) =>
        RollMessage.ThumbnailReady({
          topicId: topicByPhotoId.get(id) ?? "",
          photoId: id,
          url,
        }),
      ),
    );
  },
);

export const RollEvents = UiSchema.TaggedEnum({
  RequestedRefreshTopics: {},
});

export const Roll = Html.component({
  name: "LiveRoll",
  props: Schema.Struct({
    view: trustedJson<Extract<LiveView, { state: "roll" }>>(),
    competition: trustedJson<LiveCompetition>(),
    participantId: Schema.String,
    name: Schema.String,
    nowMs: Schema.Number,
  }),
  model: Schema.Struct({
    picked: trustedJson<Readonly<Record<string, RollPhoto>>>(),
    handedIn: trustedJson<Readonly<Record<string, RollPhoto>>>(),
    photoSeq: Schema.Number,
    handing: Schema.NullOr(trustedJson<HandIn>()),
    confirming: Schema.Boolean,
    expandedId: Schema.NullOr(Schema.String),
    inspectingId: Schema.NullOr(Schema.String),
    pickStart: Schema.NullOr(Schema.String),
    tickNow: Schema.Number,
  }),
  message: RollMessage,
  events: RollEvents,
}).make({
  init: ($) => ({
    picked: {},
    handedIn: {},
    photoSeq: 0,
    handing: null,
    confirming: false,
    expandedId: null,
    inspectingId: null,
    pickStart: null,
    tickNow: $.props.nowMs,
  }),
  subscriptions: ({ props }) => {
    const closes = props.competition.closes_at;

    return [
      closes
        ? countdownSubscription("roll-countdown", closes, {
            onTick: (nowMs) => RollMessage.CountdownTicked({ nowMs }),
            onDue: () => RollMessage.CountdownDue(),
          })
        : false,
    ];
  },
  update: {
    RequestedChooseMany: ($, { startAt }) =>
      $.evolve({ pickStart: startAt }).run(HtmlCommand.showPicker(RollPickAllRef, () => Component.noop)),
    PickedFiles: ($, { files }) => {
      if (files.length === 0) {
        return $.evolve({ pickStart: null });
      }

      const startAt = $.model.pickStart;

      return $.evolve({ pickStart: null }).run(ReadPickedExif.make({ startAt, files }));
    },
    PhotosReady: ($, { startAt, entries: readyEntries }) => {
      if (readyEntries.length === 0) {
        return $.model;
      }

      let nextSeq = $.model.photoSeq;

      const photos: Array<RollPhoto> = readyEntries.map(({ file, exif }) => {
        nextSeq += 1;

        return {
          id: `roll-${nextSeq}`,
          file,
          thumbUrl: null,
          lastModified: exif?.capturedAt ?? file.lastModified,
          exif,
        };
      });

      const filled = fillRoll(
        $.props.view.topics,
        photos,
        startAt !== null ? { existing: $.model.picked, startAt } : { existing: $.model.picked },
      );

      const added: Record<string, RollPhoto> = {};
      const thumbnailTasks: Array<ThumbnailTask> = [];

      for (const [topicId, photo] of Object.entries(filled.picked)) {
        added[topicId] = photo;
        thumbnailTasks.push({
          topicId,
          photoId: photo.id,
          file: photo.file,
          width: photo.exif?.width ?? null,
          height: photo.exif?.height ?? null,
        });
      }

      const nextPicked = { ...$.model.picked, ...added };

      let nextHanding: HandIn | null = $.model.handing;

      if (nextHanding !== null) {
        const remaining: Record<string, HandInEntry> = {};

        for (const [id, entry] of Object.entries(nextHanding)) {
          if (!(id in added)) {
            remaining[id] = entry;
          }
        }

        nextHanding = Object.keys(remaining).length > 0 ? remaining : null;
      }

      return $.evolve({
        picked: nextPicked,
        photoSeq: nextSeq,
        handing: nextHanding,
      }).run(
        ...(thumbnailTasks.length > 0 ? [GenerateRollThumbnails.make({ items: thumbnailTasks })] : []),
        ...(filled.leftOver > 0 ? [toastInfo(m.live_roll_left_over({ count: filled.leftOver }))] : []),
      );
    },
    ThumbnailReady: ($, { topicId, photoId, url }) => {
      const pickedPhoto = $.model.picked[topicId];

      if (pickedPhoto && pickedPhoto.id === photoId) {
        const oldUrl = pickedPhoto.thumbUrl;

        return $.evolve({
          picked: {
            ...$.model.picked,
            [topicId]: { ...pickedPhoto, thumbUrl: url },
          },
        }).run(...(oldUrl ? [RevokeUrlsCommand.make({ urls: [oldUrl] })] : []));
      }

      const handedPhoto = $.model.handedIn[topicId];

      if (handedPhoto && handedPhoto.id === photoId) {
        const oldUrl = handedPhoto.thumbUrl;

        return $.evolve({
          handedIn: {
            ...$.model.handedIn,
            [topicId]: { ...handedPhoto, thumbUrl: url },
          },
        }).run(...(oldUrl ? [RevokeUrlsCommand.make({ urls: [oldUrl] })] : []));
      }

      return $.run(RevokeUrlsCommand.make({ urls: [url] }));
    },
    ClearedSlot: ($, { topicId }) => {
      const old = $.model.picked[topicId];
      const nextPicked: Record<string, RollPhoto> = {};

      for (const [id, photo] of Object.entries($.model.picked)) {
        if (id !== topicId) {
          nextPicked[id] = photo;
        }
      }

      let nextHanding: HandIn | null = null;

      if ($.model.handing !== null) {
        const rest: Record<string, HandInEntry> = {};

        for (const [id, entry] of Object.entries($.model.handing)) {
          if (id !== topicId) {
            rest[id] = entry;
          }
        }

        nextHanding = Object.keys(rest).length > 0 ? rest : null;
      }

      const clearedInspect = $.model.inspectingId === topicId;

      return $.evolve({
        picked: nextPicked,
        expandedId: $.model.expandedId === topicId ? null : $.model.expandedId,
        inspectingId: clearedInspect ? null : $.model.inspectingId,
        handing: nextHanding,
      }).run(...(old?.thumbUrl ? [RevokeUrlsCommand.make({ urls: [old.thumbUrl] })] : []));
    },
    ToggledExpanded: ($, { topicId }) => $.evolve({ expandedId: $.model.expandedId === topicId ? null : topicId }),
    SelectedInspect: ($, { topicId }) => $.evolve({ inspectingId: topicId }),
    SetConfirming: ($, { open }) => $.evolve({ confirming: open }),
    ConfirmedHandIn: ($) => {
      const roll = rollState($.props.view, $.model.picked);
      const slots = roll.handIn;

      if (slots.length === 0) {
        return $.evolve({ confirming: false });
      }

      const nextHanding: Record<string, HandInEntry> = {};

      for (const slot of slots) {
        nextHanding[slot.topic.id] = { percent: 0 };
      }

      return $.evolve({ confirming: false, handing: nextHanding }).run(
        UploadBatch.make({
          participantId: $.props.participantId,
          items: slots.map((slot) => ({ topicId: slot.topic.id, file: slot.photo.file })),
        }).pipe(
          Command.match({
            onSuccess: (event) => RollMessage.UploadEventReceived({ event }),
            onFailure: (error) => RollMessage.UploadFailed({ error }),
          }),
        ),
      );
    },
    UploadEventReceived: ($, { event }) =>
      Match.value(event).pipe(
        Match.tagsExhaustive({
          SlotProgress: ({ topicId, percent }) =>
            $.evolve({
              handing: {
                ...$.model.handing,
                [topicId]: { percent },
              },
            }),
          SlotUploaded: ({ topicId }) =>
            $.evolve({
              handing: {
                ...$.model.handing,
                [topicId]: { percent: 100 },
              },
            }),
          SlotFailed: ({ topicId, reason }) =>
            $.evolve({
              handing: {
                ...$.model.handing,
                [topicId]: { percent: 0, error: uploadFailureText(reason) },
              },
            }),
          Committing: () => $.model,
          BatchFinished: ({ committed, failed }) => {
            const committedIds = new Set(committed.map((entry) => entry.topic_id));
            const nextPicked: Record<string, RollPhoto> = {};
            const nextHandedIn = { ...$.model.handedIn };

            for (const [topicId, photo] of Object.entries($.model.picked)) {
              if (committedIds.has(topicId)) {
                nextHandedIn[topicId] = photo;
              } else {
                nextPicked[topicId] = photo;
              }
            }

            const nextHanding: Record<string, HandInEntry> = {};

            for (const failure of failed) {
              nextHanding[failure.topicId] = { percent: 0, error: uploadFailureText(failure.reason) };
            }

            return $.evolve({
              picked: nextPicked,
              handedIn: nextHandedIn,
              handing: Object.keys(nextHanding).length > 0 ? nextHanding : null,
            });
          },
        }),
      ),
    UploadFailed: ($, { error }) => {
      const message = errorText(error, { TopicNotOpen: m.live_not_open_anymore() }, m.live_upload_failed());
      const failedHanding: Record<string, HandInEntry> = {};

      for (const [topicId, entry] of Object.entries($.model.handing ?? {})) {
        failedHanding[topicId] = entry.error ? entry : { percent: 0, error: message };
      }

      return $.evolve({
        handing: Object.keys(failedHanding).length > 0 ? failedHanding : null,
      });
    },
    CountdownTicked: ($, { nowMs }) => $.evolve({ tickNow: nowMs }),
    CountdownDue: ($) => $.emit(RollEvents.RequestedRefreshTopics()),
  },
  view: (h, model) => {
    const { view, competition, participantId, name } = h.props;
    const now = new Date(Math.max(h.props.nowMs, model.tickNow));
    const roll = rollState(view, model.picked);
    const states = Object.values(model.handing ?? {});
    const busy = model.handing !== null && states.some((state) => !state.error);
    const sent = states.filter((state) => state.percent === 100 && !state.error).length;
    const closes = competition.closes_at;
    const closesLeft = closes ? countdownLeft(closes, now.getTime()) : null;
    const at = (iso: string) => clockTime(iso, { zone: competition.time_zone, locale: getLocale(), now });
    const pad = (n: number) => String(n).padStart(2, "0");
    const readOnly = busy;
    const missing = roll.filled > 0;
    const ready = !busy && roll.missing === 0 && roll.handIn.length > 0;
    const full = roll.missing === 0 && roll.filled === view.total && view.total > 0;

    const items: ReadonlyArray<RollItem> = roll.slots.map((slot) => ({
      slot,
      shown: slot.photo ?? (slot.kind === "done" ? model.handedIn[slot.topic.id] : undefined),
      handing: model.handing?.[slot.topic.id],
    }));

    const trackedUrls: Array<string> = [];

    for (const photo of Object.values(model.picked)) {
      if (photo.thumbUrl !== null) {
        trackedUrls.push(photo.thumbUrl);
      }
    }

    for (const photo of Object.values(model.handedIn)) {
      if (photo.thumbUrl !== null) {
        trackedUrls.push(photo.thumbUrl);
      }
    }

    const exifContext = { competition, participantId, now };

    return h.section
      .class("flex flex-1 flex-col gap-3 last:-mb-8")
      .onMount(RevokeRollUrlsOnUnmount({ urls: trackedUrls }))
      .children(
        h.div.class("flex items-center justify-between gap-3").children(
          h.h2
            .class("min-w-0 text-[1.375rem] leading-tight font-semibold tracking-tight text-balance wrap-anywhere")
            .children(name),
          h.span
            .attr("aria-label", m.live_roll_filled({ filled: roll.filled, total: view.total }))
            .class("shrink-0 font-mono text-[1.375rem] leading-none tracking-tight tabular-nums")
            .children(pad(roll.filled), h.span.class("text-muted-foreground").children(`/${pad(view.total)}`)),
        ),
        h.ol
          .attr("aria-hidden", "true")
          .class("flex gap-1")
          .children(
            ...roll.slots.map((slot) =>
              h.li
                .key(slot.topic.id)
                .class(
                  `h-1 flex-1 rounded-full motion-safe:transition-colors motion-safe:duration-300 ${
                    slot.kind === "done" || slot.kind === "picked" || slot.kind === "replacing"
                      ? full
                        ? "bg-leaf"
                        : "bg-foreground"
                      : "bg-foreground/10"
                  }`,
                ),
            ),
          ),
        h.p
          .class("flex min-h-5 items-center gap-1.5 text-sm text-muted-foreground")
          .children(
            closes
              ? [
                  IconClock(h, { size: 15, class: "shrink-0" }),
                  closesLeft === null
                    ? m.live_roll_hand_in_by({ at: at(closes) })
                    : h.span.children(
                        Time(h, { at: closes, class: "font-medium text-foreground", children: countdown(closesLeft) }),
                        ` ${m.live_left()}`,
                      ),
                ]
              : null,
          ),
        h.ul.class("flex flex-col gap-2").children(
          ...items.map((item) =>
            RollCard(h, {
              item,
              exifContext,
              readOnly,
              missing,
              expanded: model.expandedId === item.slot.topic.id,
              onToggle: RollMessage.ToggledExpanded({ topicId: item.slot.topic.id }),
              onInspect: RollMessage.SelectedInspect({ topicId: item.slot.topic.id }),
              onChoose: RollMessage.RequestedChooseMany({ startAt: item.slot.topic.id }),
              onClear: RollMessage.ClearedSlot({ topicId: item.slot.topic.id }),
            }),
          ),
        ),
        RollLightbox(h, {
          key: "roll-lightbox",
          props: {
            entries: items.reduce<Array<RollLightboxEntry>>((acc, item) => {
              if (item.shown) {
                acc.push({
                  topicId: item.slot.topic.id,
                  topicNumber: item.slot.topic.number,
                  topicName: item.slot.topic.name ?? m.live_topic({ n: item.slot.topic.number }),
                  photoId: item.shown.id,
                  file: item.shown.file,
                  exif: rollExifFor(item, exifContext),
                  removable: canRemove(item.slot, readOnly),
                });
              }

              return acc;
            }, []),
            inspectingId: model.inspectingId,
          },
          onEmit: {
            SelectedTopic: ({ topicId }) => RollMessage.SelectedInspect({ topicId }),
            Closed: () => RollMessage.SelectedInspect({ topicId: null }),
            ClearedTopic: ({ topicId }) => RollMessage.ClearedSlot({ topicId }),
          },
        }),
        h.input
          .ref(RollPickAllRef)
          .attrs({ type: "file", multiple: "", accept: "image/*", hidden: "" })
          .value("")
          .on("change", ({ files }) => RollMessage.PickedFiles({ files: [...files] })),
        roll.handIn.length > 0 || roll.missing > 0 || busy
          ? [
              h.div.attr("aria-hidden", "true").class("h-7 shrink-0"),
              h.div
                .class(
                  "sticky bottom-0 z-10 -mx-4 mt-auto flex flex-col gap-2 px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] before:pointer-events-none before:absolute before:inset-x-0 before:-top-10 before:bottom-0 before:-z-10 before:bg-muted/80 before:backdrop-blur-xl before:backdrop-saturate-150 before:[mask-image:linear-gradient(to_bottom,transparent,black_2.5rem)] sm:-mx-5 sm:px-5 [@media(prefers-reduced-transparency:reduce)]:before:bg-muted [@media(prefers-reduced-transparency:reduce)]:before:backdrop-blur-none",
                )
                .children(
                  ready
                    ? h.p
                        .attr("aria-live", "polite")
                        .class(
                          "flex items-center justify-center gap-1.5 text-sm font-medium text-leaf-ink transition-opacity duration-200 starting:opacity-0",
                        )
                        .children(
                          IconCheck(h, { size: 15, stroke: 2.5, class: "shrink-0" }),
                          m.live_roll_ready({ count: view.total }),
                        )
                    : null,
                  busy
                    ? UiButton(h, {
                        variant: "solid",
                        class: "h-12 text-base",
                        disabled: true,
                        children: m.live_roll_handing_in({ done: sent, total: states.length }),
                      })
                    : roll.missing > 0
                      ? UiButton(h, {
                          variant: "raised",
                          class: "h-12 text-base",
                          onClick: RollMessage.RequestedChooseMany({ startAt: null }),
                          children: [
                            IconUpload(h, { size: 18 }),
                            roll.filled > 0
                              ? m.live_roll_add_missing({ count: roll.missing })
                              : m.live_roll_choose({ count: roll.missing }),
                          ],
                        })
                      : UiButton(h, {
                          variant: "solid",
                          class: "h-12 text-base",
                          onClick: RollMessage.SetConfirming({ open: true }),
                          children: m.live_roll_hand_in({ count: roll.handIn.length }),
                        }),
                ),
            ]
          : null,
        SheetView(h, {
          key: "roll-confirm-sheet",
          open: model.confirming,
          onOpenChange: (open) => RollMessage.SetConfirming({ open }),
          title: m.live_roll_confirm_title({ count: roll.handIn.length }),
          description: m.live_roll_confirm_all(),
          children: h.div.class("grid grid-cols-2 gap-3").children(
            h.button
              .attr("type", "button")
              .attr("data-slot", "drawer-close")
              .class("h-12 rounded-full bg-transparent text-base")
              .on("click", RollMessage.SetConfirming({ open: false }))
              .children(m.live_cancel()),
            UiButton(h, {
              variant: "solid",
              "data-agent-confirm": m.live_roll_confirm_all(),
              class: "h-12 rounded-full text-base",
              onClick: RollMessage.ConfirmedHandIn(),
              children: m.live_roll_confirm_action(),
            }),
          ),
        }),
      );
  },
});

const RollCard = <M>(
  h: Html.H<M>,
  opts: {
    readonly item: RollItem;
    readonly exifContext: { readonly competition: LiveCompetition; readonly participantId: string; readonly now: Date };
    readonly readOnly: boolean;
    readonly missing: boolean;
    readonly expanded: boolean;
    readonly onToggle: M;
    readonly onInspect: M;
    readonly onChoose: M;
    readonly onClear: M;
  },
) => {
  const { item, exifContext, readOnly, missing, expanded } = opts;
  const { slot, shown, handing } = item;
  const { topic, kind } = slot;
  const name = topic.name ?? m.live_topic({ n: topic.number });

  const at = (iso: string) =>
    clockTime(iso, { zone: exifContext.competition.time_zone, locale: getLocale(), now: exifContext.now });

  const exif = shown ? rollExifFor(item, exifContext) : null;
  const removable = canRemove(slot, readOnly);
  const canChoose = kind === "empty" && !readOnly;
  const expandable = Boolean(shown);
  const interactive = expandable || canChoose;
  const isOpen = expanded && expandable;
  const square = "size-14 rounded-xl [corner-shape:squircle]";

  const detail =
    handing?.error ??
    (handing
      ? handing.percent === 100
        ? m.live_uploaded()
        : m.live_uploading()
      : kind === "empty"
        ? missing
          ? m.live_roll_no_photo()
          : null
        : kind === "replacing"
          ? m.live_roll_replacing()
          : kind === "missed"
            ? m.live_missed()
            : kind === "locked"
              ? topic.opens_at
                ? m.live_opens({ at: at(topic.opens_at) })
                : m.live_not_open_yet()
              : null);

  let rowTrigger = h.button
    .attr("type", "button")
    .disabled(!interactive)
    .class("flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-start disabled:cursor-default");

  if (interactive) {
    rowTrigger = rowTrigger.attr("data-roll-trigger", "");
  }

  if (shown) {
    rowTrigger = rowTrigger.attr("aria-expanded", isOpen ? "true" : "false").on("click", opts.onToggle);
  } else if (canChoose) {
    rowTrigger = rowTrigger.on("click", opts.onChoose);
  }

  let exifDrawer = exif
    ? h.div.class(
        `grid transition-[grid-template-rows] duration-220 ease-(--ease-snappy) motion-reduce:transition-none ${
          isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`,
      )
    : null;

  if (exifDrawer && !isOpen) {
    exifDrawer = exifDrawer.attr("aria-hidden", "true").attr("inert", "");
  }

  return h.li
    .key(topic.id)
    .class(
      `overflow-hidden rounded-xl bg-card ${
        interactive
          ? `group/card shadow-[inset_0_1px_0_light-dark(rgb(255_255_255/0.8),rgb(255_255_255/0.04)),0_1px_2px_light-dark(rgb(0_0_0/0.06),rgb(0_0_0/0.28)),0_2px_6px_-2px_light-dark(rgb(0_0_0/0.05),rgb(0_0_0/0.22))] ease-(--ease-snappy) [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-[inset_0_1px_0_light-dark(rgb(255_255_255/0.9),rgb(255_255_255/0.06)),0_2px_4px_light-dark(rgb(0_0_0/0.08),rgb(0_0_0/0.35)),0_6px_14px_-6px_light-dark(rgb(0_0_0/0.09),rgb(0_0_0/0.3))] ${
              expandable
                ? "transition-[box-shadow] duration-150"
                : "transition-[scale,box-shadow] duration-150 has-[[data-roll-trigger]:active]:shadow-[0_1px_1px_light-dark(rgb(0_0_0/0.04),rgb(0_0_0/0.2))] motion-safe:has-[[data-roll-trigger]:active]:scale-[0.99]"
            }`
          : ""
      }`,
    )
    .children(
      h.div
        .class(
          `flex min-h-18 items-center gap-3 px-3 py-2.5 ${
            expandable
              ? "transition-colors duration-150 ease-(--ease-snappy) has-[[data-roll-trigger]:active]:bg-foreground/[0.03]"
              : ""
          }`,
        )
        .children(
          h.div.class("relative shrink-0").children(
            shown
              ? h.button
                  .attr("type", "button")
                  .attr("aria-label", m.live_roll_inspect({ topic: name }))
                  .class(
                    `block cursor-pointer overflow-hidden bg-muted transition-[scale] duration-150 ease-(--ease-snappy) active:scale-[0.97] motion-reduce:active:scale-100 ${square}`,
                  )
                  .on("click", opts.onInspect)
                  .children(
                    shown.thumbUrl !== null
                      ? h.img
                          .attrs({ src: shown.thumbUrl, alt: "" })
                          .class(
                            "size-full object-cover transition-[opacity,scale] duration-180 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:scale-[1.03]",
                          )
                      : null,
                  )
              : kind === "done"
                ? h.span
                    .class(`${square} flex items-center justify-center bg-muted text-muted-foreground`)
                    .children(IconCheck(h, { size: 22, stroke: 2.25 }))
                : canChoose
                  ? h.button
                      .attr("type", "button")
                      .attr("data-roll-trigger", "")
                      .attr("aria-label", m.live_roll_add({ topic: name }))
                      .class(
                        `${square} flex cursor-pointer items-center justify-center bg-muted transition-[background-color,color] duration-150 ease-out [@media(hover:hover)_and_(pointer:fine)]:group-hover/card:bg-foreground/[0.08] [@media(hover:hover)_and_(pointer:fine)]:group-hover/card:text-foreground ${
                          missing ? "text-foreground" : "text-muted-foreground"
                        }`,
                      )
                      .on("click", opts.onChoose)
                      .children(IconPlus(h, { size: 22, stroke: 2.25 }))
                  : h.span.class(`${square} block border border-border`),
            handing && !handing.error
              ? UploadRing(h, { percent: handing.percent, label: `${name}: ${detail ?? ""}` })
              : null,
          ),
          rowTrigger.children(
            h.div
              .class("grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2.5 gap-y-0.5")
              .children(
                h.span
                  .class("font-mono text-[0.9375rem] leading-none text-muted-foreground tabular-nums")
                  .children(String(topic.number).padStart(2, "0")),
                h.span
                  .class(
                    `font-medium wrap-anywhere ${kind === "locked" || kind === "missed" ? "text-muted-foreground" : ""}`,
                  )
                  .children(name),
                detail
                  ? h.span
                      .class(`col-start-2 text-sm ${handing?.error ? "text-safelight-ink" : "text-muted-foreground"}`)
                      .children(detail)
                  : exif
                    ? h.time
                        .class("col-start-2 font-mono text-xs text-muted-foreground tabular-nums")
                        .children(exif.capturedTime)
                    : null,
              ),
            shown
              ? IconChevronDown(h, {
                  size: 16,
                  class: `shrink-0 text-muted-foreground transition-transform duration-220 ease-(--ease-snappy) motion-reduce:transition-none ${isOpen ? "rotate-180" : ""}`,
                })
              : null,
          ),
        ),
      exifDrawer && exif
        ? exifDrawer.children(
            h.div.class("min-h-0 overflow-hidden").children(
              h.div
                .class(
                  `flex flex-col gap-3 border-t border-border bg-muted/35 px-3 py-3 transition-opacity ease-(--ease-snappy) motion-reduce:transition-none ${
                    isOpen ? "opacity-100 duration-180" : "opacity-0 duration-120"
                  }`,
                )
                .children(
                  ExifGrid(h, { exif }),
                  h.div.class("flex items-center gap-2 border-t border-border/70 pt-2.5").children(
                    h.button
                      .attr("type", "button")
                      .attr("aria-label", m.live_roll_fullscreen())
                      .class(
                        "flex size-8 items-center justify-center rounded-full bg-card ring-1 ring-border transition-[scale,background-color] duration-150 ease-(--ease-snappy) active:scale-[0.96] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                      )
                      .on("click", opts.onInspect)
                      .children(IconMaximize(h, { size: 15 })),
                    removable
                      ? h.button
                          .attr("type", "button")
                          .attr("aria-label", m.live_roll_clear({ topic: name }))
                          .class(
                            "ms-auto flex size-8 items-center justify-center rounded-full bg-card text-safelight-ink ring-1 ring-border transition-[scale,background-color] duration-150 ease-(--ease-snappy) active:scale-[0.96] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted",
                          )
                          .on("click", opts.onClear)
                          .children(IconTrash(h, { size: 15 }))
                      : null,
                  ),
                ),
            ),
          )
        : null,
    );
};

const UploadRing = <M>(h: Html.H<M>, opts: { readonly percent: number; readonly label: string }) => {
  const circumference = 2 * Math.PI * 10;
  const rounded = Math.round(opts.percent);

  return h.div
    .attr("role", "progressbar")
    .attr("data-slot", "progress")
    .attr("aria-label", opts.label)
    .attr("aria-valuemin", "0")
    .attr("aria-valuemax", "100")
    .attr("aria-valuenow", String(rounded))
    .class(
      "absolute inset-0 flex min-w-0 items-center justify-center rounded-xl bg-black/40 text-white [corner-shape:squircle]",
    )
    .children(
      opts.percent === 100
        ? IconCheck(h, { size: 22, stroke: 3, class: "transition-opacity duration-200 starting:opacity-0" })
        : h.svg
            .attrs({ "aria-hidden": "true", viewBox: "0 0 24 24" })
            .class("size-6 -rotate-90")
            .children(
              h.circle.attrs({
                cx: "12",
                cy: "12",
                r: "10",
                fill: "none",
                stroke: "currentColor",
                "stroke-opacity": "0.3",
                "stroke-width": "2.5",
              }),
              h.circle
                .attrs({
                  cx: "12",
                  cy: "12",
                  r: "10",
                  fill: "none",
                  stroke: "currentColor",
                  "stroke-width": "2.5",
                  "stroke-linecap": "round",
                  "stroke-dasharray": String(circumference),
                  "stroke-dashoffset": String(circumference * (1 - opts.percent / 100)),
                })
                .class("motion-safe:transition-[stroke-dashoffset] motion-safe:duration-150"),
            ),
    );
};
