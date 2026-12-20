import type { ValidationFinding } from "@blikka/photos/validate";
import * as Schema from "effect/Schema";
import type * as Html from "effect/ui/html/Html";
import type { LiveCompetition } from "@/api/live.ts";
import {
  IconAlertTriangle,
  IconCheck,
  IconChevronDown,
  IconMaximize,
  IconPlus,
  IconTrash,
} from "@/components/icons.ts";
import { TopicSponsorBadge } from "@/components/SponsorStrip.ts";
import { capturedAtMs, DetectedImageType, PhotoExif } from "@/lib/exif.ts";
import { findingTone, formatParticipantFinding } from "@/lib/validationMessages.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { clockTime, formatFileSize, type RollSlot, shotAt } from "../LivePage.logic.ts";
import { ExifGrid, type RollLightboxExif } from "../RollLightbox.ts";

// A picked roll photo: original file kept for upload and lightbox, plus a lazily generated small thumbnail URL.
export const RollPhotoSchema = Schema.Struct({
  id: Schema.String,
  file: Schema.instanceOf(File),
  thumbUrl: Schema.NullOr(Schema.String),
  lastModified: Schema.Number,
  exif: Schema.NullOr(PhotoExif),
  detectedType: Schema.NullOr(DetectedImageType),
  headerHash: Schema.NullOr(Schema.String),
});

export type RollPhoto = typeof RollPhotoSchema.Type;

export type HandInEntry = {
  readonly percent: number;
  readonly error?: string | undefined;
};

export type HandIn = Readonly<Record<string, HandInEntry>>;

export type RollItem = {
  readonly slot: RollSlot<RollPhoto>;
  readonly shown: RollPhoto | undefined;
  readonly handing: HandInEntry | undefined;
};

export const rollExifFor = (
  item: RollItem,
  opts: { readonly competition: LiveCompetition; readonly participantId: string; readonly now: Date },
): RollLightboxExif => {
  const exif = item.shown?.exif ?? null;
  const capturedMs = capturedAtMs(exif) ?? item.shown?.lastModified ?? opts.now.getTime();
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

  const focalValue = exif?.focal_length_35mm ?? exif?.focal_length;

  return {
    camera: exif?.camera ?? "—",
    lens: exif?.lens ?? "—",
    focal: focalValue !== null && focalValue !== undefined ? `${focalValue}mm` : "—",
    aperture: exif?.aperture !== null && exif?.aperture !== undefined ? `f/${exif.aperture}` : "—",
    shutter: exif?.shutter_speed ? `${exif.shutter_speed}s` : "—",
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

export const canRemove = (slot: RollSlot<RollPhoto>, readOnly: boolean) => !readOnly && slot.photo !== null;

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

export const RollCard = <M>(
  h: Html.H<M>,
  opts: {
    readonly item: RollItem;
    readonly exifContext: { readonly competition: LiveCompetition; readonly participantId: string; readonly now: Date };
    readonly readOnly: boolean;
    readonly missing: boolean;
    readonly expanded: boolean;
    readonly findings?: ReadonlyArray<ValidationFinding> | undefined;
    readonly onToggle: M;
    readonly onInspect: M;
    readonly onChoose: M;
    readonly onClear: M;
  },
) => {
  const { item, exifContext, readOnly, missing, expanded } = opts;
  const findings = opts.findings ?? [];
  const hasBlocking = findings.some((finding) => findingTone(finding) === "error");
  const primaryFinding = findings.find((finding) => findingTone(finding) === "error") ?? findings[0];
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
                kind !== "locked" ? TopicSponsorBadge(h, { sponsor: topic.sponsor, compact: true }) : null,
                detail
                  ? h.span
                      .class(`col-start-2 text-sm ${handing?.error ? "text-safelight-ink" : "text-muted-foreground"}`)
                      .children(detail)
                  : primaryFinding
                    ? h.span
                        .class(
                          `col-start-2 flex items-center gap-1.5 text-xs ${
                            hasBlocking ? "text-safelight-ink" : "text-golden-hour-ink"
                          }`,
                        )
                        .children(
                          IconAlertTriangle(h, { size: 13, class: "shrink-0" }),
                          h.span.class("truncate").children(formatParticipantFinding(primaryFinding)),
                        )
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
                  findings.length > 0
                    ? h.ul.class("flex flex-col gap-1.5").children(
                        ...findings.map((finding, index) => {
                          const isError = findingTone(finding) === "error";

                          return h.li
                            .key(`${finding.rule}-${finding.code}-${index}`)
                            .class(
                              `flex items-start gap-2 rounded-lg px-2.5 py-2 text-xs ${
                                isError
                                  ? "bg-safelight/10 text-safelight-ink"
                                  : "bg-golden-hour/10 text-golden-hour-ink"
                              }`,
                            )
                            .children(
                              IconAlertTriangle(h, { size: 14, class: "mt-0.5 shrink-0" }),
                              h.span.children(formatParticipantFinding(finding)),
                            );
                        }),
                      )
                    : null,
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
