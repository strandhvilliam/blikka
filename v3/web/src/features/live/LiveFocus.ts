import * as Match from "effect/Match";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import { Collapsible } from "effect/ui/kit";
import * as Mount from "effect/ui/Mount";
import { errorText } from "@/api/client.ts";
import { UploadBatch } from "@/api/uploads.ts";
import { FormError } from "@/components/FormError.ts";
import {
  IconAlertTriangle,
  IconAspectRatio,
  IconCheck,
  IconChevronDown,
  IconLock,
  IconPlus,
  IconX,
} from "@/components/icons.ts";
import { TopicSponsorBadge } from "@/components/SponsorStrip.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { capturedAtMs } from "@/lib/exif.ts";
import { findingTone, formatParticipantFinding, validateLivePhotos } from "@/lib/validationMessages.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import {
  CONFIRMED_HOLD_MS,
  LEAVING_TRANSITION_MS,
  recordUploadCommitted,
  recordUploadCommitting,
  recordUploadProgress,
  startFocusUpload,
  tickUploadSweep,
} from "./focus/FocusUpload.logic.ts";
import {
  FocusEvents,
  FocusFileInputRef,
  FocusMessage,
  formatExifLine,
  LiveFocusDef,
  MeasureImageDimensions,
  photoOf,
  ReadFocusExif,
  RevokeUrlCommand,
  RevokeUrlOnUnmount,
  uploadSweepSubscription,
  WaitForFocusConfirm,
  WaitForFocusFinish,
  WaitForFocusLeave,
} from "./focus/LiveFocus.def.ts";
import { FocusUploadRing, TopicList } from "./focus/TopicList.ts";
import { uploadFailureText } from "./focus/UploadSheet.ts";
import { countdownLeft, countdownSubscription, Time } from "./LiveCountdown.ts";
import { aspectLabel, clockTime, countdown, formatFileSize } from "./LivePage.logic.ts";

export { FocusEvents, type Photo, photoOf } from "./focus/LiveFocus.def.ts";

export { UploadSheet, UploadSheetEvents, uploadFailureText } from "./focus/UploadSheet.ts";

export const Focus = LiveFocusDef.make({
  init: ($) => ({
    photo: null,
    dimensions: null,
    fit: "contain",
    upload: null,
    pastOpen: false,
    error: null,
    tickNow: $.props.nowMs,
  }),
  subscriptions: ({ model, props }) => {
    const { current } = props.view;
    const isOpen = current.status === "open";
    const targetIso = isOpen ? current.closes_at : current.opens_at;

    return [
      targetIso
        ? countdownSubscription("focus-countdown", targetIso, {
            onTick: (nowMs) => FocusMessage.CountdownTicked({ nowMs }),
            onDue: () => FocusMessage.CountdownDue(),
          })
        : false,
      uploadSweepSubscription(model.upload?.phase === "uploading"),
    ];
  },
  update: {
    OpenedPicker: ($) => $.run(HtmlCommand.showPicker(FocusFileInputRef, () => Component.noop)),
    PickedFile: ($, { file }) => {
      const oldUrl = $.model.photo?.url;
      const photo = photoOf(file);

      return $.evolve({ photo, error: null }).run(
        ...(oldUrl ? [RevokeUrlCommand.make({ url: oldUrl })] : []),
        ReadFocusExif.make({ url: photo.url, file, timeZone: $.props.competition.time_zone }),
      );
    },
    ExifLoaded: ($, { url, inspection }) =>
      $.model.photo?.url === url
        ? $.evolve({
            photo: {
              ...$.model.photo,
              lastModified: capturedAtMs(inspection.exif) ?? $.model.photo.file.lastModified,
              exif: inspection.exif,
              detectedType: inspection.detectedType,
              headerHash: inspection.headerHash,
            },
          })
        : $.model,
    ClearedPhoto: ($) => {
      const oldUrl = $.model.photo?.url;

      return $.evolve({ photo: null, error: null }).run(...(oldUrl ? [RevokeUrlCommand.make({ url: oldUrl })] : []));
    },
    ToggledFit: ($) => $.evolve({ fit: $.model.fit === "cover" ? "contain" : "cover" }),
    ImageMeasured: ($, { url, width, height }) => $.evolve({ dimensions: { url, width, height } }),
    ClickedUpload: ($) => {
      if (!$.model.photo || $.model.upload !== null) {
        return $.model;
      }

      const validation = validateLivePhotos($.props.competition, [...$.props.view.past, $.props.view.current], {
        [$.props.view.current.id]: $.model.photo,
      });

      const currentBlocking = validation.findings.some(
        (finding) => findingTone(finding) === "error" && finding.topic_ids.includes($.props.view.current.id),
      );

      if (currentBlocking) {
        return $.evolve({ error: m.live_val_blocking_single() });
      }

      return $.evolve({ upload: startFocusUpload(Date.now()), error: null })
        .emit(FocusEvents.UploadActivityChanged({ active: true }))
        .run(
          UploadBatch.make({
            participantId: $.props.participantId,
            items: [{ topicId: $.props.view.current.id, file: $.model.photo.file }],
            deferInvalidate: true,
          }).pipe(
            Command.match({
              onSuccess: (event) => FocusMessage.UploadEventReceived({ event }),
              onFailure: (error) => FocusMessage.UploadFailed({ error }),
            }),
          ),
        );
    },
    UploadSweepTicked: ($, { nowMs }) => {
      if ($.model.upload === null || $.model.upload.phase !== "uploading") {
        return $.model;
      }

      const { state, delayToConfirmMs } = tickUploadSweep($.model.upload, nowMs);

      return delayToConfirmMs !== null
        ? $.evolve({ upload: state }).run(WaitForFocusConfirm.make({ delayMs: delayToConfirmMs }))
        : $.evolve({ upload: state });
    },
    UploadEventReceived: ($, { event }) => {
      const upload = $.model.upload;

      if (upload === null) {
        return $.model;
      }

      return Match.value(event).pipe(
        Match.tagsExhaustive({
          SlotProgress: ({ percent }) => $.evolve({ upload: recordUploadProgress(upload, percent) }),
          SlotUploaded: () => $.evolve({ upload: recordUploadProgress(upload, 100) }),
          SlotFailed: () => $.model,
          Committing: () => $.evolve({ upload: recordUploadCommitting(upload, Date.now()) }),
          BatchFinished: ({ committed, failed }) => {
            if (committed.length > 0) {
              const { state, delayToConfirmMs, confirmedNow } = recordUploadCommitted(upload, Date.now());

              if (confirmedNow) {
                return $.evolve({ upload: state, error: null }).run(
                  WaitForFocusLeave.make({ delayMs: CONFIRMED_HOLD_MS }),
                );
              }

              if (delayToConfirmMs !== null) {
                return $.evolve({ upload: state, error: null }).run(
                  WaitForFocusConfirm.make({ delayMs: delayToConfirmMs }),
                );
              }

              return $.evolve({ upload: state, error: null });
            }

            const reason = failed[0]?.reason ?? "upload_failed";

            return $.evolve({ upload: null, error: uploadFailureText(reason) }).emit(
              FocusEvents.UploadActivityChanged({ active: false }),
            );
          },
        }),
      );
    },
    UploadFailed: ($, { error }) =>
      $.evolve({
        upload: null,
        error: errorText(error, { TopicNotOpen: m.live_not_open_anymore() }, m.live_upload_failed()),
      }).emit(FocusEvents.UploadActivityChanged({ active: false })),
    ConfirmBeatReached: ($) => {
      if ($.model.upload?.phase !== "committing") {
        return $.model;
      }

      return $.evolve({
        upload: { ...$.model.upload, phase: "confirmed", displayPercent: 100 },
      }).run(WaitForFocusLeave.make({ delayMs: CONFIRMED_HOLD_MS }));
    },
    LeaveBeatReached: ($) => {
      if ($.model.upload?.phase !== "confirmed") {
        return $.model;
      }

      return $.evolve({
        upload: { ...$.model.upload, phase: "leaving" },
      }).run(WaitForFocusFinish.make({ delayMs: LEAVING_TRANSITION_MS }));
    },
    LeaveTransitionFinished: ($) => {
      if ($.model.upload?.phase !== "leaving") {
        return $.model;
      }

      return $.emit(FocusEvents.UploadCompleted());
    },
    ToggledPast: ($, { open }) => $.evolve({ pastOpen: open }),
    ClickedReplaceTopic: ($, { topic }) => $.emit(FocusEvents.RequestedUpload({ topic })),
    CountdownTicked: ($, { nowMs }) => $.evolve({ tickNow: nowMs }),
    CountdownDue: ($) => ($.model.upload !== null ? $.model : $.emit(FocusEvents.RequestedRefreshTopics())),
  },
  view: (h, model) => {
    const { current, past, upcoming, total } = h.props.view;
    const { competition } = h.props;
    const now = new Date(Math.max(h.props.nowMs, model.tickNow));
    const locale = getLocale();
    const at = (iso: string) => clockTime(iso, { zone: competition.time_zone, locale, now });
    const pad = (n: number) => String(n).padStart(2, "0");
    const topicName = current.name ?? m.live_topic({ n: current.number });
    const isOpen = current.status === "open";
    const done = past.filter((topic) => topic.status === "done").length;
    const photo = model.photo;
    const photoDimensions = photo && model.dimensions?.url === photo.url ? model.dimensions : null;

    const currentValidation = photo
      ? validateLivePhotos(competition, [...past, current], { [current.id]: photo })
      : null;

    const currentFindings =
      currentValidation?.findings.filter((finding) => finding.topic_ids.includes(current.id)) ?? [];

    const hasBlocking = currentFindings.some((finding) => findingTone(finding) === "error");
    const upload = model.upload;
    const uploadConfirmed = upload?.phase === "confirmed" || upload?.phase === "leaving";
    const leaving = upload?.phase === "leaving";
    const closesLeft = isOpen && current.closes_at ? countdownLeft(current.closes_at, now.getTime()) : null;
    const opensLeft = !isOpen && current.opens_at ? countdownLeft(current.opens_at, now.getTime()) : null;

    const pastSummaryParts: Array<string> = [];

    if (done > 0) {
      pastSummaryParts.push(m.live_done_count({ count: done }));
    }

    if (past.length > done) {
      pastSummaryParts.push(m.live_missed_count({ count: past.length - done }));
    }

    return h.section
      .class(
        `flex flex-1 flex-col gap-3 transition-[opacity,transform] duration-[210ms] ease-(--ease-snappy) last:-mb-8 ${
          leaving ? "pointer-events-none opacity-0 motion-safe:-translate-y-1.5 motion-safe:scale-[0.985]" : ""
        }`,
      )
      .onMount(RevokeUrlOnUnmount({ url: photo?.url ?? null }))
      .children(
        h.input
          .ref(FocusFileInputRef)
          .attrs({ type: "file", accept: "image/*", hidden: "" })
          .value("")
          .on("change", ({ files }) => {
            const file = files[0];

            return file ? FocusMessage.PickedFile({ file }) : undefined;
          }),
        past.length > 0
          ? Collapsible(h, {
              key: "focus-past",
              props: { open: model.pastOpen },
              onEmit: {
                Toggled: ({ open }) => FocusMessage.ToggledPast({ open }),
                Settled: () => undefined,
              },
              view: (collapsible) =>
                collapsible.root(h.div.attr("data-slot", "collapsible").class("border-0 bg-transparent p-0")).children(
                  collapsible
                    .trigger(
                      h.button
                        .attr("data-slot", "collapsible-trigger")
                        .class(
                          "group flex h-11 w-full items-center gap-2 rounded-xl px-1 text-sm font-medium text-muted-foreground",
                        ),
                    )
                    .children(
                      done > 0 ? IconCheck(h, { size: 16, class: "text-leaf-ink" }) : null,
                      pastSummaryParts.join(" · "),
                      IconChevronDown(h, {
                        size: 16,
                        class:
                          "ms-auto motion-safe:transition-transform motion-safe:duration-200 group-data-open:rotate-180",
                      }),
                    ),
                  collapsible.panel(h.div.attr("data-slot", "collapsible-panel"))?.children(
                    TopicList(h, {
                      topics: past,
                      competition,
                      now,
                      onReplace: (topic) => FocusMessage.ClickedReplaceTopic({ topic }),
                    }),
                  ),
                ),
            })
          : null,
        h.div.class("flex flex-col gap-1").children(
          h.div
            .class(
              "flex items-center justify-between gap-3 font-mono text-[0.6875rem] tracking-wider text-muted-foreground uppercase",
            )
            .children(
              h.span
                .class("flex items-center gap-1.5")
                .children(
                  h.span
                    .attr("aria-hidden", "true")
                    .class(
                      `size-1.5 rounded-full transition-colors duration-[220ms] ${
                        uploadConfirmed ? "bg-leaf" : isOpen ? "bg-safelight" : "bg-muted-foreground/40"
                      }`,
                    ),
                  isOpen ? m.live_focus_topic() : m.live_focus_upcoming(),
                ),
              isOpen && current.closes_at
                ? closesLeft === null
                  ? h.span.class("tabular-nums").children(m.live_closes({ at: at(current.closes_at) }))
                  : h.span
                      .class(closesLeft < 5 * 60_000 ? "text-safelight-ink" : "")
                      .children(
                        Time(h, { at: current.closes_at, children: countdown(closesLeft) }),
                        ` ${m.live_left()}`,
                      )
                : null,
            ),
          h.div.class("flex items-baseline justify-between gap-3").children(
            h.h2
              .class("min-w-0 text-[1.75rem] leading-tight font-semibold tracking-tight text-balance wrap-anywhere")
              .children(topicName),
            h.span
              .attr("aria-label", m.live_topic_of({ n: current.number, total }))
              .class("shrink-0 font-mono text-[1.75rem] leading-none tracking-tight tabular-nums")
              .children(pad(current.number), h.span.class("text-muted-foreground").children(`/${pad(total)}`)),
          ),
          TopicSponsorBadge(h, { sponsor: current.sponsor }),
        ),
        h.div
          .class(
            `relative w-full overflow-hidden rounded-2xl [corner-shape:squircle] ${
              photo
                ? "bg-card shadow-[0_1px_2px_rgb(0_0_0/0.05),0_10px_24px_-12px_rgb(0_0_0/0.09)] ring-1 ring-foreground/[0.06]"
                : "grain-card"
            } ${upcoming.length > 0 ? "aspect-[4/5]" : "min-h-96 flex-1"}`,
          )
          .children(
            photo
              ? [
                  h.button
                    .attr("type", "button")
                    .attr("aria-label", m.live_replace_photo())
                    .disabled(upload !== null)
                    .class(
                      "absolute inset-0 block transition-[scale] duration-150 ease-(--ease-snappy) active:scale-[0.985] motion-reduce:active:scale-100",
                    )
                    .on("click", FocusMessage.OpenedPicker())
                    .children(
                      h.img
                        .attrs({ src: photo.url, alt: topicName, decoding: "async" })
                        .class(
                          `size-full transition-[opacity,scale] duration-250 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:scale-[0.97] ${
                            model.fit === "cover" ? "object-cover" : "object-contain"
                          }`,
                        )
                        .onMount(
                          MeasureImageDimensions({ url: photo.url }).pipe(
                            Mount.map(({ url, width, height }) => FocusMessage.ImageMeasured({ url, width, height })),
                          ),
                        ),
                    ),
                  h.div
                    .class(
                      `absolute inset-x-3 top-3 flex items-center justify-between gap-2 transition-opacity duration-150 ease-out ${
                        upload !== null ? "pointer-events-none opacity-0" : ""
                      }`,
                    )
                    .children(
                      h.button
                        .attr("type", "button")
                        .disabled(upload !== null)
                        .class(
                          "flex h-8 items-center gap-1.5 rounded-full bg-black/55 px-3 font-mono text-[0.6875rem] text-white uppercase backdrop-blur-md transition-[scale,background-color] duration-150 ease-(--ease-snappy) active:scale-95 motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/75",
                        )
                        .on("click", FocusMessage.ToggledFit())
                        .children(
                          IconAspectRatio(h, { size: 14 }),
                          model.fit === "cover" ? m.live_focus_fill() : m.live_focus_fit(),
                        ),
                      h.button
                        .attr("type", "button")
                        .disabled(upload !== null)
                        .attr("aria-label", m.live_roll_clear({ topic: topicName }))
                        .class(
                          "flex size-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition-[scale,background-color] duration-150 ease-(--ease-snappy) active:scale-95 motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/75",
                        )
                        .on("click", FocusMessage.ClearedPhoto())
                        .children(IconX(h, { size: 15, stroke: 2.5 })),
                    ),
                  upload !== null
                    ? FocusUploadRing(h, {
                        phase: upload.phase,
                        percent: upload.displayPercent,
                        label: `${topicName}: ${m.live_uploading()}`,
                      })
                    : null,
                ]
              : h.button
                  .attr("type", "button")
                  .disabled(!isOpen)
                  .class(
                    "group absolute inset-0 flex flex-col items-center justify-center gap-3 text-muted-foreground transition-[scale,background-color] duration-150 ease-(--ease-snappy) active:scale-[0.985] disabled:pointer-events-none disabled:opacity-60 motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-foreground/[0.015]",
                  )
                  .on("click", FocusMessage.OpenedPicker())
                  .children(
                    h.div
                      .attr("aria-hidden", "true")
                      .class("pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3")
                      .children(
                        h.div.class("border-r border-b border-border/60"),
                        h.div.class("border-r border-b border-border/60"),
                        h.div.class("border-b border-border/60"),
                        h.div.class("border-r border-b border-border/60"),
                        h.div.class("border-r border-b border-border/60"),
                        h.div.class("border-b border-border/60"),
                        h.div.class("border-r border-b border-border/60"),
                        h.div.class("border-r border-b border-border/60"),
                        h.div,
                      ),
                    h.span
                      .class(
                        "relative flex size-16 items-center justify-center rounded-full border border-foreground/12 bg-muted/65 text-foreground transition-[scale,background-color,border-color] duration-150 ease-(--ease-snappy) group-active:scale-95 motion-reduce:group-active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:group-hover:border-foreground/22 [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-muted",
                      )
                      .children(isOpen ? IconPlus(h, { size: 26, stroke: 1.75 }) : IconLock(h, { size: 22 })),
                    h.span
                      .class("relative text-sm font-medium text-foreground")
                      .children(isOpen ? m.live_choose_photo() : m.live_not_open_yet()),
                  ),
          ),
        h.div
          .class(
            "flex min-h-4 items-center justify-between gap-3 px-1 font-mono text-xs text-muted-foreground tabular-nums",
          )
          .children(
            photo
              ? [
                  h.span
                    .class("truncate transition-opacity duration-200 starting:opacity-0")
                    .children(formatExifLine(photo.exif)),
                  h.span
                    .class("shrink-0 transition-opacity duration-200 starting:opacity-0")
                    .children(
                      photoDimensions
                        ? `${aspectLabel(photoDimensions.width, photoDimensions.height)} · ${formatFileSize(photo.file.size)}`
                        : photo.exif?.width && photo.exif?.height
                          ? `${aspectLabel(photo.exif.width, photo.exif.height)} · ${formatFileSize(photo.file.size)}`
                          : formatFileSize(photo.file.size),
                    ),
                ]
              : isOpen
                ? [
                    h.span.class("truncate opacity-45").children("f/— · —s · ISO —"),
                    h.span.class("shrink-0 opacity-45").children("JPG · HEIC"),
                  ]
                : current.opens_at
                  ? [
                      h.span
                        .class("truncate")
                        .children(
                          opensLeft !== null
                            ? [
                                `${m.live_opens({ at: at(current.opens_at) })} · `,
                                Time(h, { at: current.opens_at, children: countdown(opensLeft) }),
                              ]
                            : m.live_opens({ at: at(current.opens_at) }),
                        ),
                      h.span.class("shrink-0").children(`${pad(current.number)}/${pad(total)}`),
                    ]
                  : [
                      h.span.class("truncate").children(m.live_not_open_yet()),
                      h.span.class("shrink-0").children(`${pad(current.number)}/${pad(total)}`),
                    ],
          ),
        currentFindings.length > 0
          ? h.ul
              .attr("aria-live", "polite")
              .class("flex flex-col gap-1.5")
              .children(
                ...currentFindings.map((finding, index) => {
                  const isError = findingTone(finding) === "error";

                  return h.li
                    .key(`${finding.rule}-${finding.code}-${index}`)
                    .class(
                      `flex items-start gap-2 rounded-xl border px-3 py-2 text-sm ${
                        isError
                          ? "border-safelight/25 bg-safelight/10 text-safelight-ink"
                          : "border-golden-hour/25 bg-golden-hour/10 text-golden-hour-ink"
                      }`,
                    )
                    .children(
                      IconAlertTriangle(h, { size: 15, class: "mt-0.5 shrink-0" }),
                      h.span.children(formatParticipantFinding(finding)),
                    );
                }),
              )
          : null,
        upcoming.length > 0
          ? h.div.class("flex flex-col gap-1 pt-2").children(
              h.h3.class("px-1 text-sm font-medium text-muted-foreground").children(m.live_up_next()),
              TopicList(h, {
                topics: upcoming,
                competition,
                now,
                onReplace: (topic) => FocusMessage.ClickedReplaceTopic({ topic }),
              }),
            )
          : null,
        isOpen
          ? [
              h.div.attr("aria-hidden", "true").class("h-4 shrink-0"),
              h.div
                .class(
                  "sticky bottom-0 z-10 -mx-4 mt-auto flex flex-col gap-2 px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] before:pointer-events-none before:absolute before:inset-x-0 before:-top-10 before:bottom-0 before:-z-10 before:bg-muted/80 before:backdrop-blur-xl before:backdrop-saturate-150 before:[mask-image:linear-gradient(to_bottom,transparent,black_2.5rem)] sm:-mx-5 sm:px-5 [@media(prefers-reduced-transparency:reduce)]:before:bg-muted [@media(prefers-reduced-transparency:reduce)]:before:backdrop-blur-none",
                )
                .children(
                  FormError(h, model.error),
                  upload !== null
                    ? UiButton(h, {
                        variant: "solid",
                        tone: uploadConfirmed ? "success" : undefined,
                        class: "h-12 gap-2 text-base tabular-nums",
                        busy: true,
                        children: uploadConfirmed
                          ? [IconCheck(h, { size: 18, stroke: 2.5 }), m.live_handed_in()]
                          : upload.phase === "committing"
                            ? m.live_saving_photo()
                            : `${m.live_uploading()} ${Math.round(upload.displayPercent)}%`,
                      })
                    : photo
                      ? UiButton(h, {
                          variant: "solid",
                          class: "h-12 text-base",
                          disabled: hasBlocking,
                          onClick: FocusMessage.ClickedUpload(),
                          children: m.live_upload(),
                        })
                      : UiButton(h, {
                          variant: "solid",
                          class: "h-12 text-base",
                          onClick: FocusMessage.OpenedPicker(),
                          children: m.live_choose_photo(),
                        }),
                ),
            ]
          : null,
      );
  },
});
