import * as Effect from "effect/Effect";
import * as Match from "effect/Match";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import { Collapsible } from "effect/ui/kit";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import { type ApiError, errorText, trustedJson } from "@/api/client.ts";
import type { LiveCompetition } from "@/api/live.ts";
import { UploadBatch, UploadEvent, type UploadFailureReason } from "@/api/uploads.ts";
import { FormError } from "@/components/FormError.ts";
import {
  IconAspectRatio,
  IconCheck,
  IconChevronDown,
  IconLock,
  IconPhoto,
  IconPlus,
  IconX,
} from "@/components/icons.ts";
import { SheetView } from "@/components/Sheet.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { type ClientPhotoExif, readPhotoExif } from "@/lib/exif.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { countdownLeft, countdownSubscription, Time } from "./LiveCountdown.ts";
import {
  aspectLabel,
  clockTime,
  countdown,
  formatFileSize,
  type LiveView,
  type NumberedTopic,
  replaceable,
} from "./LivePage.logic.ts";

// A picked photo: the file, kept for upload, its object URL preview, and parsed EXIF when available.
export type Photo = {
  readonly file: File;
  readonly url: string;
  readonly lastModified: number;
  readonly delay: number;
  readonly exif: ClientPhotoExif | null;
};

export const photoOf = (file: File, delay = 0, exif: ClientPhotoExif | null = null): Photo => ({
  file,
  url: URL.createObjectURL(file),
  lastModified: exif?.capturedAt ?? file.lastModified,
  delay,
  exif,
});

export const uploadFailureText = (reason: UploadFailureReason): string =>
  reason === "topic_not_open" ? m.live_not_open_anymore() : m.live_upload_failed();

const formatExifLine = (exif: ClientPhotoExif | null): string => {
  const aperture = exif?.aperture !== null && exif?.aperture !== undefined ? `f/${exif.aperture}` : "f/—";
  const shutter = exif?.shutterSpeed ? `${exif.shutterSpeed}s` : "—s";
  const iso = exif?.iso !== null && exif?.iso !== undefined ? `ISO ${exif.iso}` : "ISO —";

  return `${aperture} · ${shutter} · ${iso}`;
};

const RevokeUrlCommand = Command.make("LiveRevokeObjectUrl", { args: { url: Schema.String } }, ({ url }) =>
  Effect.sync(() => {
    URL.revokeObjectURL(url);

    return Component.noop;
  }),
);

const RevokeUrlOnUnmount = Mount.make(
  "LiveRevokeUrlOnUnmount",
  { args: { url: Schema.NullOr(Schema.String) } },
  (_node: HTMLElement, initialArgs, changes) => {
    let latestUrl = initialArgs.url;

    return Effect.scoped(
      Effect.gen(function* () {
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            if (latestUrl) {
              URL.revokeObjectURL(latestUrl);
            }
          }),
        );

        yield* Stream.runForEach(changes, ({ url }) =>
          Effect.sync(() => {
            latestUrl = url;
          }),
        );
      }),
    ).pipe(Effect.as(Component.noop));
  },
);

const MeasureImageDimensions = Mount.makeStream(
  "FocusMeasureImageDimensions",
  { args: { url: Schema.String } },
  (img: HTMLImageElement, initialArgs, changes) =>
    Stream.callback<{ readonly url: string; readonly width: number; readonly height: number }>((queue) =>
      Effect.gen(function* () {
        let currentUrl = initialArgs.url;

        const report = () => {
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            Queue.offerUnsafe(queue, { url: currentUrl, width: img.naturalWidth, height: img.naturalHeight });
          }
        };

        const onLoad = () => report();

        img.addEventListener("load", onLoad);
        report();

        yield* Effect.forkScoped(
          Stream.runForEach(changes, ({ url }) =>
            Effect.sync(() => {
              currentUrl = url;
              report();
            }),
          ),
        );

        yield* Effect.addFinalizer(() => Effect.sync(() => img.removeEventListener("load", onLoad)));
      }),
    ),
);

const FocusFileInputRef = Html.ref("FocusFileInput", "input");

const FocusMessage = UiSchema.TaggedEnum({
  OpenedPicker: {},
  PickedFile: { file: Schema.instanceOf(File) },
  ExifLoaded: { url: Schema.String, exif: Schema.NullOr(trustedJson<ClientPhotoExif>()) },
  ClearedPhoto: {},
  ToggledFit: {},
  ImageMeasured: { url: Schema.String, width: Schema.Number, height: Schema.Number },
  ClickedUpload: {},
  UploadEventReceived: { event: UploadEvent },
  UploadFailed: { error: trustedJson<ApiError>() },
  ToggledPast: { open: Schema.Boolean },
  ClickedReplaceTopic: { topic: trustedJson<NumberedTopic>() },
  CountdownTicked: { nowMs: Schema.Number },
  CountdownDue: {},
});

const ReadFocusExif = Command.make(
  "FocusReadExif",
  { args: { url: Schema.String, file: Schema.instanceOf(File) } },
  ({ url, file }) => readPhotoExif(file).pipe(Effect.map((exif) => FocusMessage.ExifLoaded({ url, exif }))),
);

export const FocusEvents = UiSchema.TaggedEnum({
  RequestedUpload: { topic: trustedJson<NumberedTopic>() },
  RequestedRefreshTopics: {},
});

export const Focus = Html.component({
  name: "LiveFocus",
  props: Schema.Struct({
    view: trustedJson<Extract<LiveView, { state: "focus" }>>(),
    competition: trustedJson<LiveCompetition>(),
    participantId: Schema.String,
    nowMs: Schema.Number,
  }),
  model: Schema.Struct({
    photo: Schema.NullOr(trustedJson<Photo>()),
    dimensions: Schema.NullOr(
      Schema.Struct({
        url: Schema.String,
        width: Schema.Number,
        height: Schema.Number,
      }),
    ),
    fit: Schema.Literals(["cover", "contain"]),
    uploading: Schema.NullOr(Schema.Number),
    pastOpen: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
    tickNow: Schema.Number,
  }),
  message: FocusMessage,
  events: FocusEvents,
}).make({
  init: ($) => ({
    photo: null,
    dimensions: null,
    fit: "contain",
    uploading: null,
    pastOpen: false,
    error: null,
    tickNow: $.props.nowMs,
  }),
  subscriptions: ({ props }) => {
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
    ];
  },
  update: {
    OpenedPicker: ($) => $.run(HtmlCommand.showPicker(FocusFileInputRef, () => Component.noop)),
    PickedFile: ($, { file }) => {
      const oldUrl = $.model.photo?.url;
      const photo = photoOf(file);

      return $.evolve({ photo, error: null }).run(
        ...(oldUrl ? [RevokeUrlCommand.make({ url: oldUrl })] : []),
        ReadFocusExif.make({ url: photo.url, file }),
      );
    },
    ExifLoaded: ($, { url, exif }) =>
      $.model.photo?.url === url ? $.evolve({ photo: { ...$.model.photo, exif } }) : $.model,
    ClearedPhoto: ($) => {
      const oldUrl = $.model.photo?.url;

      return $.evolve({ photo: null, error: null }).run(...(oldUrl ? [RevokeUrlCommand.make({ url: oldUrl })] : []));
    },
    ToggledFit: ($) => $.evolve({ fit: $.model.fit === "cover" ? "contain" : "cover" }),
    ImageMeasured: ($, { url, width, height }) => $.evolve({ dimensions: { url, width, height } }),
    ClickedUpload: ($) => {
      if (!$.model.photo || $.model.uploading !== null) {
        return $.model;
      }

      return $.evolve({ uploading: 0, error: null }).run(
        UploadBatch.make({
          participantId: $.props.participantId,
          items: [{ topicId: $.props.view.current.id, file: $.model.photo.file }],
        }).pipe(
          Command.match({
            onSuccess: (event) => FocusMessage.UploadEventReceived({ event }),
            onFailure: (error) => FocusMessage.UploadFailed({ error }),
          }),
        ),
      );
    },
    UploadEventReceived: ($, { event }) =>
      Match.value(event).pipe(
        Match.tagsExhaustive({
          SlotProgress: ({ percent }) => $.evolve({ uploading: percent }),
          SlotUploaded: () => $.evolve({ uploading: 100 }),
          SlotFailed: () => $.model,
          Committing: () => $.evolve({ uploading: 100 }),
          BatchFinished: ({ committed, failed }) => {
            if (committed.length > 0) {
              return $.evolve({ uploading: null, error: null });
            }

            const reason = failed[0]?.reason ?? "upload_failed";

            return $.evolve({ uploading: null, error: uploadFailureText(reason) });
          },
        }),
      ),
    UploadFailed: ($, { error }) =>
      $.evolve({
        uploading: null,
        error: errorText(error, { TopicNotOpen: m.live_not_open_anymore() }, m.live_upload_failed()),
      }),
    ToggledPast: ($, { open }) => $.evolve({ pastOpen: open }),
    ClickedReplaceTopic: ($, { topic }) => $.emit(FocusEvents.RequestedUpload({ topic })),
    CountdownTicked: ($, { nowMs }) => $.evolve({ tickNow: nowMs }),
    CountdownDue: ($) => $.emit(FocusEvents.RequestedRefreshTopics()),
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
    const uploading = model.uploading;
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
      .class("flex flex-1 flex-col gap-3 last:-mb-8")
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
                    .class(`size-1.5 rounded-full ${isOpen ? "bg-safelight" : "bg-muted-foreground/40"}`),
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
                    .disabled(uploading !== null)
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
                  uploading === null
                    ? h.div.class("absolute inset-x-3 top-3 flex items-center justify-between gap-2").children(
                        h.button
                          .attr("type", "button")
                          .class(
                            "flex h-8 items-center gap-1.5 rounded-full bg-black/55 px-3 font-mono text-[0.6875rem] text-white uppercase backdrop-blur-md transition-[scale,background-color] duration-150 ease-(--ease-snappy) active:scale-95 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/75",
                          )
                          .on("click", FocusMessage.ToggledFit())
                          .children(
                            IconAspectRatio(h, { size: 14 }),
                            model.fit === "cover" ? m.live_focus_fill() : m.live_focus_fit(),
                          ),
                        h.button
                          .attr("type", "button")
                          .attr("aria-label", m.live_roll_clear({ topic: topicName }))
                          .class(
                            "flex size-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition-[scale,background-color] duration-150 ease-(--ease-snappy) active:scale-90 motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/75",
                          )
                          .on("click", FocusMessage.ClearedPhoto())
                          .children(IconX(h, { size: 15, stroke: 2.5 })),
                      )
                    : null,
                  uploading !== null
                    ? FocusUploadRing(h, { percent: uploading, label: `${topicName}: ${m.live_uploading()}` })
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
                  uploading !== null
                    ? UiButton(h, {
                        variant: "solid",
                        class: "h-12 text-base",
                        disabled: true,
                        children: `${m.live_uploading()} ${Math.round(uploading)}%`,
                      })
                    : photo
                      ? UiButton(h, {
                          variant: "solid",
                          class: "h-12 text-base",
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

const FocusUploadRing = <M>(h: Html.H<M>, opts: { readonly percent: number; readonly label: string }) => {
  const circumference = 2 * Math.PI * 18;
  const rounded = Math.round(opts.percent);

  return h.div
    .attr("role", "progressbar")
    .attr("data-slot", "progress")
    .attr("aria-label", opts.label)
    .attr("aria-valuemin", "0")
    .attr("aria-valuemax", "100")
    .attr("aria-valuenow", String(rounded))
    .class(
      "absolute inset-0 flex min-w-0 flex-col items-center justify-center gap-2 bg-black/45 text-white backdrop-blur-[2px] transition-opacity duration-200 starting:opacity-0",
    )
    .children(
      h.svg
        .attrs({ "aria-hidden": "true", viewBox: "0 0 44 44" })
        .class("size-11 -rotate-90")
        .children(
          h.circle.attrs({
            cx: "22",
            cy: "22",
            r: "18",
            fill: "none",
            stroke: "currentColor",
            "stroke-opacity": "0.28",
            "stroke-width": "3",
          }),
          h.circle
            .attrs({
              cx: "22",
              cy: "22",
              r: "18",
              fill: "none",
              stroke: "currentColor",
              "stroke-width": "3",
              "stroke-linecap": "round",
              "stroke-dasharray": String(circumference),
              "stroke-dashoffset": String(circumference * (1 - opts.percent / 100)),
            })
            .class("motion-safe:transition-[stroke-dashoffset] motion-safe:duration-150"),
        ),
      h.span.class("font-mono text-xs tabular-nums").children(`${rounded}%`),
    );
};

const TopicList = <M>(
  h: Html.H<M>,
  opts: {
    readonly topics: ReadonlyArray<NumberedTopic>;
    readonly competition: LiveCompetition;
    readonly now: Date;
    readonly onReplace: (topic: NumberedTopic) => M;
  },
) => {
  const { topics, competition, now, onReplace } = opts;
  const locale = getLocale();
  const at = (iso: string) => clockTime(iso, { zone: competition.time_zone, locale, now });

  const detail = (topic: NumberedTopic) => {
    if (topic.status === "done") {
      return h.span
        .class("flex items-center gap-1 text-leaf-ink")
        .children(IconCheck(h, { size: 14, stroke: 2.5 }), m.live_done());
    }

    if (topic.status === "missed") {
      return m.live_missed();
    }

    if (topic.status === "locked") {
      return topic.opens_at ? m.live_opens({ at: at(topic.opens_at) }) : m.live_not_open_yet();
    }

    return null;
  };

  return h.ul.class("flex flex-col divide-y divide-border overflow-hidden rounded-xl bg-card").children(
    ...topics.map((topic) => {
      const topicDetail = detail(topic);

      return h.li
        .key(topic.id)
        .class("flex min-h-15 items-center gap-3 px-4 py-2.5")
        .children(
          h.span
            .class("w-6 shrink-0 font-mono text-xs text-muted-foreground tabular-nums")
            .children(String(topic.number).padStart(2, "0")),
          h.div
            .class("flex min-w-0 flex-1 flex-col")
            .children(
              h.span
                .class(
                  `font-medium wrap-anywhere ${topic.status === "locked" || topic.status === "missed" ? "text-muted-foreground" : ""}`,
                )
                .children(topic.name ?? m.live_topic({ n: topic.number })),
              topicDetail ? h.span.class("text-sm text-muted-foreground").children(topicDetail) : null,
            ),
          replaceable(topic, now)
            ? UiButton(h, {
                variant: "ghost",
                class: "h-10 shrink-0 text-muted-foreground",
                onClick: onReplace(topic),
                children: m.live_replace(),
              })
            : null,
        );
    }),
  );
};

const UploadSheetFileRef = Html.ref("UploadSheetFile", "input");

const UploadSheetMessage = UiSchema.TaggedEnum({
  Reset: {},
  OpenChanged: { open: Schema.Boolean },
  OpenedPicker: {},
  PickedFile: { file: Schema.instanceOf(File) },
  UploadEventReceived: { event: UploadEvent },
  UploadFailed: { error: trustedJson<ApiError>() },
  AutoCloseElapsed: {},
});

const DelayAutoClose = Command.make("UploadSheetAutoClose", {}, () =>
  Effect.sleep("700 millis").pipe(Effect.as(UploadSheetMessage.AutoCloseElapsed())),
);

export const UploadSheetEvents = UiSchema.TaggedEnum({
  OpenChanged: { open: Schema.Boolean },
});

export const UploadSheet = Html.component({
  name: "LiveUploadSheet",
  props: Schema.Struct({
    topic: trustedJson<NumberedTopic>(),
    open: Schema.Boolean,
    participantId: Schema.String,
  }),
  model: Schema.Struct({
    step: Schema.Literals(["pick", "uploading", "uploaded"]),
    file: Schema.String,
    percent: Schema.Number,
    error: Schema.NullOr(Schema.String),
  }),
  message: UploadSheetMessage,
  events: UploadSheetEvents,
}).make({
  init: () => ({
    step: "pick",
    file: "",
    percent: 0,
    error: null,
  }),
  onPropsChange: (props, previous) => {
    if (!props.open && previous.open) {
      return UploadSheetMessage.Reset();
    }

    return undefined;
  },
  update: {
    Reset: ($) => $.evolve({ step: "pick", file: "", percent: 0, error: null }),
    OpenChanged: ($, { open }) => {
      if (!open && $.model.step !== "pick") {
        return $.model;
      }

      return $.emit(UploadSheetEvents.OpenChanged({ open }));
    },
    OpenedPicker: ($) => $.run(HtmlCommand.showPicker(UploadSheetFileRef, () => Component.noop)),
    PickedFile: ($, { file }) =>
      $.evolve({ step: "uploading", file: file.name, percent: 0, error: null }).run(
        UploadBatch.make({
          participantId: $.props.participantId,
          items: [{ topicId: $.props.topic.id, file }],
        }).pipe(
          Command.match({
            onSuccess: (event) => UploadSheetMessage.UploadEventReceived({ event }),
            onFailure: (error) => UploadSheetMessage.UploadFailed({ error }),
          }),
        ),
      ),
    UploadEventReceived: ($, { event }) =>
      Match.value(event).pipe(
        Match.tagsExhaustive({
          SlotProgress: ({ percent }) => $.evolve({ percent }),
          SlotUploaded: () => $.evolve({ percent: 100 }),
          SlotFailed: () => $.model,
          Committing: () => $.evolve({ percent: 100 }),
          BatchFinished: ({ committed, failed }) => {
            if (committed.length > 0) {
              return $.evolve({ step: "uploaded", percent: 100, error: null }).run(DelayAutoClose.make({}));
            }

            const reason = failed[0]?.reason ?? "upload_failed";

            return $.evolve({ step: "pick", percent: 0, error: uploadFailureText(reason) });
          },
        }),
      ),
    UploadFailed: ($, { error }) =>
      $.evolve({
        step: "pick",
        percent: 0,
        error: errorText(error, { TopicNotOpen: m.live_not_open_anymore() }, m.live_upload_failed()),
      }),
    AutoCloseElapsed: ($) => $.emit(UploadSheetEvents.OpenChanged({ open: false })),
  },
  view: (h, model) => {
    const { topic, open } = h.props;
    const pct = model.step === "uploaded" ? 100 : Math.round(model.percent);

    return SheetView(h, {
      key: "live-upload-sheet",
      open,
      onOpenChange: (next) => UploadSheetMessage.OpenChanged({ open: next }),
      title: topic.status === "done" ? m.live_replace_photo() : m.live_upload(),
      description: `${m.live_topic({ n: topic.number })}${topic.name ? ` · ${topic.name}` : ""}`,
      children:
        model.step === "pick"
          ? [
              h.input
                .ref(UploadSheetFileRef)
                .attrs({ type: "file", accept: "image/*", hidden: "" })
                .value("")
                .on("change", ({ files }) => {
                  const file = files[0];

                  return file ? UploadSheetMessage.PickedFile({ file }) : undefined;
                }),
              h.button
                .attr("type", "button")
                .class(
                  "flex h-40 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-muted/50 font-medium transition-[scale,background-color] duration-150 ease-(--ease-snappy) hover:bg-muted active:scale-[0.98] motion-reduce:active:scale-100",
                )
                .on("click", UploadSheetMessage.OpenedPicker())
                .children(
                  IconPhoto(h, { size: 32, stroke: 1.5, class: "text-muted-foreground" }),
                  m.live_choose_photo(),
                ),
              FormError(h, model.error),
              h.button
                .attr("type", "button")
                .attr("data-slot", "drawer-close")
                .class("h-11")
                .on("click", UploadSheetMessage.OpenChanged({ open: false }))
                .children(m.live_cancel()),
            ]
          : h.div.class("flex h-40 flex-col justify-center gap-3 rounded-2xl bg-muted/50 px-4").children(
              h.div.class("flex items-center gap-3").children(
                h.span
                  .class("flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted")
                  .children(
                    model.step === "uploaded"
                      ? IconCheck(h, { size: 20, stroke: 2.5, class: "text-leaf-ink" })
                      : IconPhoto(h, { size: 20, class: "text-muted-foreground" }),
                  ),
                h.div.class("flex min-w-0 flex-col").children(
                  h.span.class("truncate font-mono text-sm").children(model.file),
                  h.span
                    .attr("aria-live", "polite")
                    .class("text-sm text-muted-foreground")
                    .children(model.step === "uploaded" ? m.live_uploaded() : m.live_uploading()),
                ),
              ),
              h.div
                .attr("role", "progressbar")
                .attr("data-slot", "progress")
                .attr("aria-label", m.live_uploading())
                .attr("aria-valuemin", "0")
                .attr("aria-valuemax", "100")
                .attr("aria-valuenow", String(pct))
                .class("min-w-0")
                .children(
                  h.div
                    .attr("data-slot", "progress-track")
                    .class("h-1.5 rounded-full")
                    .children(
                      h.div
                        .attr("data-slot", "progress-indicator")
                        .class(
                          `rounded-full motion-safe:transition-[width] motion-safe:duration-150 ${
                            model.step === "uploaded" ? "bg-leaf" : "bg-safelight"
                          }`,
                        )
                        .style({ width: `${pct}%` }),
                    ),
                ),
            ),
    });
  },
});
