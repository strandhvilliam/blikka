import * as Match from "effect/Match";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import { errorText } from "@/api/client.ts";
import { UploadBatch } from "@/api/uploads.ts";
import { IconAlertTriangle, IconCheck, IconClock, IconUpload } from "@/components/icons.ts";
import { SheetView } from "@/components/Sheet.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { toastInfo } from "@/components/ui/toast.ts";
import { capturedAtMs } from "@/lib/exif.ts";
import {
  findingTone,
  formatParticipantFinding,
  groupFindingsByTopic,
  validateLivePhotos,
} from "@/lib/validationMessages.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { countdownLeft, countdownSubscription, Time } from "./LiveCountdown.ts";
import { uploadFailureText } from "./LiveFocus.ts";
import { clockTime, countdown, fillRoll, rollState } from "./LivePage.logic.ts";
import {
  GenerateRollThumbnails,
  LiveRollDef,
  ReadPickedExif,
  RevokeRollUrlsOnUnmount,
  RevokeUrlsCommand,
  RollEvents,
  RollMessage,
  RollPickAllRef,
  type ThumbnailTask,
} from "./roll/LiveRoll.def.ts";
import {
  canRemove,
  type HandIn,
  type HandInEntry,
  RollCard,
  rollExifFor,
  type RollItem,
  type RollPhoto,
} from "./roll/RollCard.ts";
import { RollLightbox, type RollLightboxEntry } from "./RollLightbox.ts";

export { RollEvents } from "./roll/LiveRoll.def.ts";

export const Roll = LiveRollDef.make({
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

      return $.evolve({ pickStart: null }).run(
        ReadPickedExif.make({ startAt, timeZone: $.props.competition.time_zone, files }),
      );
    },
    PhotosReady: ($, { startAt, entries: readyEntries }) => {
      if (readyEntries.length === 0) {
        return $.model;
      }

      let nextSeq = $.model.photoSeq;

      const photos: Array<RollPhoto> = readyEntries.map(({ file, inspection }) => {
        nextSeq += 1;

        return {
          id: `roll-${nextSeq}`,
          file,
          thumbUrl: null,
          lastModified: capturedAtMs(inspection.exif) ?? file.lastModified,
          exif: inspection.exif,
          detectedType: inspection.detectedType,
          headerHash: inspection.headerHash,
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
      const validation = validateLivePhotos($.props.competition, $.props.view.topics, $.model.picked);

      if (slots.length === 0 || validation.blocking_count > 0) {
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
    const validation = validateLivePhotos(competition, view.topics, model.picked);
    const groupedFindings = groupFindingsByTopic(validation.findings);
    const hasBlocking = validation.blocking_count > 0;
    const hasWarnings = validation.warning_count > 0 || validation.unverified_count > 0;
    const ready = !busy && roll.missing === 0 && roll.handIn.length > 0 && !hasBlocking;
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
        groupedFindings.rollWide.length > 0
          ? h.ul
              .attr("aria-live", "polite")
              .class("flex flex-col gap-1.5")
              .children(
                ...groupedFindings.rollWide.map((finding, index) => {
                  const isError = findingTone(finding) === "error";

                  return h.li
                    .key(`${finding.rule}-${finding.code}-${index}`)
                    .class(
                      `flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm ${
                        isError
                          ? "border-safelight/25 bg-safelight/10 text-safelight-ink"
                          : "border-golden-hour/25 bg-golden-hour/10 text-golden-hour-ink"
                      }`,
                    )
                    .children(
                      IconAlertTriangle(h, { size: 16, class: "mt-0.5 shrink-0" }),
                      h.span.children(formatParticipantFinding(finding)),
                    );
                }),
              )
          : null,
        h.ul.class("flex flex-col gap-2").children(
          ...items.map((item) =>
            RollCard(h, {
              item,
              exifContext,
              readOnly,
              missing,
              expanded: model.expandedId === item.slot.topic.id,
              findings: groupedFindings.byTopic.get(item.slot.topic.id),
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
                  hasBlocking
                    ? h.p
                        .attr("aria-live", "polite")
                        .class("flex items-center justify-center gap-1.5 text-sm font-medium text-safelight-ink")
                        .children(IconAlertTriangle(h, { size: 15, class: "shrink-0" }), m.live_val_blocking_roll())
                    : ready
                      ? h.p
                          .attr("aria-live", "polite")
                          .class(
                            `flex items-center justify-center gap-1.5 text-sm font-medium transition-opacity duration-200 starting:opacity-0 ${
                              hasWarnings ? "text-golden-hour-ink" : "text-leaf-ink"
                            }`,
                          )
                          .children(
                            hasWarnings
                              ? IconAlertTriangle(h, { size: 15, class: "shrink-0" })
                              : IconCheck(h, { size: 15, stroke: 2.5, class: "shrink-0" }),
                            hasWarnings ? m.live_val_warning_roll() : m.live_roll_ready({ count: view.total }),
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
                          disabled: hasBlocking,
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
          description: hasWarnings ? m.live_val_confirm_with_warnings() : m.live_roll_confirm_all(),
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
