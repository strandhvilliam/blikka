import type * as Html from "effect/ui/html/Html";
import { Dialog } from "effect/ui/kit";
import type { Participant, Submission } from "@/api/participants.ts";
import {
  IconAlertTriangle,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconLock,
  IconMaximize,
  IconPhotoOff,
  IconX,
  type IconRenderer,
} from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { position as padded } from "@/lib/format.ts";
import { clock, formatIn } from "@/lib/timeZone.ts";
import { type DisplayExif, exifFor, type PhotoIssue, type Viewing } from "./exif.ts";

const thumbUrlOf = (submission: Submission): string | null =>
  submission.photo?.thumb_url ?? submission.photo?.url ?? null;

const viewUrlOf = (submission: Submission): string | null =>
  submission.photo?.view_url ?? submission.photo?.url ?? null;

const MissingPhoto = <M>(h: Html.H<M>, label = "No image") =>
  h.span
    .class("flex size-full flex-col items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground")
    .children(IconPhotoOff(h, { size: 18, stroke: 1.75 }), label);

const IndexChip = <M>(h: Html.H<M>, position: number) =>
  h.span
    .class(
      "inline-flex h-[18px] shrink-0 items-center justify-center rounded-[4px] bg-muted px-1.5 text-[10.5px] font-medium text-muted-foreground tabular-nums",
    )
    .children(padded(position));

export const PhotoCard = <M>(
  h: Html.H<M>,
  opts: Viewing & {
    readonly flag: string | null;
    readonly timeZone: string;
    readonly onOpen: M;
  },
) => {
  const { position, name, submission, flag, timeZone, onOpen } = opts;
  const exif = exifFor(submission);
  const photoUrl = thumbUrlOf(submission);

  let card = h.button
    .attr("type", "button")
    .attr("data-slot", "participant-photo-card")
    .on("click", onOpen)
    .class(
      "group flex w-full min-w-0 cursor-pointer flex-col overflow-hidden rounded-lg bg-card text-start focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-(--ui-ring-border)",
    );

  if (flag) {
    card = card.attr("data-flagged", "");
  }

  return card.children(
    h.span
      .attr("data-slot", "participant-photo-media")
      .class("relative block aspect-[4/3] w-full overflow-hidden bg-muted")
      .children(
        photoUrl !== null
          ? h.img
              .attr("data-slot", "participant-photo-img")
              .attr("src", photoUrl)
              .attr("alt", name)
              .attr("loading", "lazy")
              .attr("decoding", "async")
              .class("block size-full object-cover")
          : MissingPhoto(h),
      ),
    h.span.class("flex flex-col gap-1.5 px-[11px] pt-2.5 pb-[11px]").children(
      h.span.class("flex items-center justify-between gap-1.5").children(
        h.span
          .class("flex min-w-0 items-center gap-1.5")
          .children(
            IndexChip(h, position),
            h.span.class("min-w-0 truncate text-[13px] font-medium tracking-[-0.01em] text-foreground").children(name),
          ),
        flag
          ? h.span
              .attr("title", flag)
              .class("inline-flex shrink-0 items-center text-golden-hour")
              .children(IconAlertTriangle(h, { size: 13, stroke: 2.4 }), h.span.class("sr-only").children(flag))
          : null,
      ),
      h.span
        .class("flex items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums")
        .children(
          exif.hasExif
            ? h.span
                .class("min-w-0 truncate opacity-85")
                .children(
                  [
                    exif.focal !== null ? `${exif.focal}mm` : "—",
                    exif.aperture !== null ? `f/${exif.aperture}` : "f/—",
                    exif.shutter ?? "—",
                  ].join(" · "),
                )
            : h.span.class("min-w-0 truncate opacity-55").children("No EXIF"),
          h.time
            .attr("datetime", submission.created_at)
            .class("shrink-0 opacity-65")
            .children(clock(submission.created_at, timeZone)),
        ),
    ),
  );
};

const timeLeft = (until: Date, now: Date) => {
  const minutes = Math.max(0, Math.ceil((until.getTime() - now.getTime()) / 60_000));

  return minutes < 60 ? `${minutes} min left` : `${Math.floor(minutes / 60)} h ${minutes % 60} min left`;
};

const emptyFrames: Readonly<
  Record<
    Participant["topics"][number],
    {
      readonly label: string;
      readonly icon: IconRenderer;
      readonly borderClass: string;
      readonly surfaceClass: string;
      readonly className: string;
    }
  >
> = {
  open: {
    label: "Open",
    icon: IconClock,
    borderClass: "border-blue-hour/45",
    surfaceClass: "bg-blue-hour/6 text-blue-hour-ink",
    className: "border-blue-hour/45 bg-blue-hour/6 text-blue-hour-ink",
  },
  locked: {
    label: "Not open yet",
    icon: IconLock,
    borderClass: "border-border",
    surfaceClass: "bg-page/60 text-muted-foreground",
    className: "border-border bg-page/60 text-muted-foreground",
  },
  missed: {
    label: "Missed",
    icon: IconPhotoOff,
    borderClass: "border-burn/40",
    surfaceClass: "bg-burn/6 text-burn",
    className: "border-burn/40 bg-burn/6 text-burn",
  },
  done: {
    label: "No photo",
    icon: IconPhotoOff,
    borderClass: "border-border",
    surfaceClass: "bg-page/60 text-muted-foreground",
    className: "border-border bg-page/60 text-muted-foreground",
  },
};

export const EmptyCard = <M>(
  h: Html.H<M>,
  opts: {
    readonly position: number;
    readonly name: string;
    readonly status: Participant["topics"][number];
    readonly until: Date | null;
    readonly now: Date;
  },
) => {
  const { position, name, status, until, now } = opts;
  const frame = emptyFrames[status];

  return h.div
    .class(`flex w-full min-w-0 flex-col overflow-hidden rounded-lg border border-dashed ${frame.borderClass}`)
    .children(
      h.div
        .class(
          `flex aspect-[4/3] w-full flex-col items-center justify-center gap-1.5 text-xs font-medium ${frame.surfaceClass}`,
        )
        .children(
          frame.icon(h, { size: 17, stroke: 1.75 }),
          frame.label,
          status === "open" && until && until > now
            ? h.span.class("font-normal text-muted-foreground").children(timeLeft(until, now))
            : null,
        ),
      h.div
        .class(
          `flex flex-1 items-center gap-1.5 border-t border-dashed ${frame.borderClass} bg-card/70 px-[11px] py-2.5`,
        )
        .children(
          IndexChip(h, position),
          h.span
            .class("min-w-0 truncate text-[13px] font-medium tracking-[-0.01em] text-muted-foreground")
            .children(name),
        ),
    );
};

const detail = <M>(h: Html.H<M>, term: string, value: UiChild<M>) => [
  h.dt.class("text-muted-foreground").children(term),
  h.dd.class("min-w-0 text-end text-foreground").children(value),
];

export const ExifDetails = <M>(
  h: Html.H<M>,
  opts: {
    readonly exif: DisplayExif;
    readonly timeZone: string;
    readonly layout?: "dialog" | "rail" | undefined;
  },
) => {
  const { exif, timeZone } = opts;
  const rail = opts.layout === "rail";

  if (!exif.hasExif) {
    return h.div
      .class(
        rail
          ? "rounded-lg border border-border bg-card px-3 py-2.5 text-xs text-muted-foreground"
          : "rounded-lg bg-page px-3 py-2.5 text-xs text-muted-foreground",
      )
      .children("No EXIF metadata embedded in this file.");
  }

  return h.dl
    .class(
      rail
        ? "grid grid-cols-[5rem_minmax(0,1fr)] items-baseline gap-x-2.5 gap-y-2.5 text-[13px]"
        : "grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-[13px]",
    )
    .children(
      ...detail(
        h,
        "Taken",
        exif.takenAt
          ? h.time
              .attr("datetime", exif.takenAt.toISOString())
              .class("font-mono text-xs")
              .children(formatIn(exif.takenAt, timeZone))
          : "—",
      ),
      ...detail(h, "Camera", exif.camera ?? "—"),
      ...detail(h, "Focal", exif.focal !== null ? `${exif.focal}mm` : "—"),
      ...detail(h, "Aperture", exif.aperture !== null ? `f/${exif.aperture}` : "—"),
      ...detail(h, "Shutter", exif.shutter ? `${exif.shutter} s` : "—"),
      ...detail(h, "ISO", exif.iso !== null ? String(exif.iso) : "—"),
      ...detail(h, "File", `${exif.format} · ${exif.size}`),
    );
};

// Centered hero stage for single-topic events: uncropped fit with full EXIF living beside it in the rail.
export const SinglePhotoStage = <M>(
  h: Html.H<M>,
  opts: {
    readonly name: string;
    readonly submission: Submission;
    readonly flag: string | null;
    readonly timeZone: string;
    readonly onOpen: M;
  },
) => {
  const { name, submission, flag, timeZone, onOpen } = opts;
  const photoUrl = viewUrlOf(submission);

  return h.div.class("flex min-h-0 flex-1 flex-col gap-3").children(
    h.button
      .attr("type", "button")
      .attr("aria-label", `Inspect ${name} full size`)
      .disabled(photoUrl === null)
      .on("click", onOpen)
      .class(
        "group relative flex min-h-[24rem] flex-1 cursor-zoom-in items-center justify-center rounded-2xl bg-muted/45 p-4 transition-colors duration-150 ease-out hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ui-ring-border)] disabled:cursor-default disabled:hover:bg-muted/45 md:min-h-[30rem] md:p-8",
      )
      .children(
        photoUrl !== null
          ? h.img
              .attr("src", photoUrl)
              .attr("alt", name)
              .attr("decoding", "async")
              .class(
                `max-h-[calc(100dvh-15rem)] max-w-full rounded-lg bg-muted object-contain shadow-[0_12px_32px_-12px_rgb(0_0_0/0.18)] transition-[scale,opacity] duration-150 ease-[var(--ease-snappy)] group-active:scale-[0.99] ${
                  flag ? "ring-2 ring-golden-hour/85" : "ring-1 ring-black/6 dark:ring-white/10"
                }`,
              )
          : MissingPhoto(h, "Photo file unavailable"),
        photoUrl !== null
          ? h.span
              .attr("aria-hidden", "true")
              .class(
                "pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 backdrop-blur-md transition-opacity duration-150 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100",
              )
              .children(IconMaximize(h, { size: 12 }), "Full size")
          : null,
      ),
    h.div.class("flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-0.5 text-[13.5px]").children(
      h.span.class("min-w-0 truncate font-medium text-foreground").children(name),
      h.span.class("flex shrink-0 items-center gap-2").children(
        flag
          ? h.span
              .attr("title", flag)
              .class("inline-flex items-center text-golden-hour")
              .children(IconAlertTriangle(h, { size: 14, stroke: 2.3 }), h.span.class("sr-only").children(flag))
          : null,
        h.time
          .attr("datetime", submission.created_at)
          .class("font-mono text-xs text-muted-foreground")
          .children(`Submitted ${formatIn(submission.created_at, timeZone)}`),
      ),
    ),
  );
};

const singleEmptyLabels: Readonly<Record<Participant["topics"][number], string>> = {
  open: "Waiting for upload",
  locked: "Not open yet",
  missed: "Missed",
  done: "No photo",
};

export const SingleEmptyStage = <M>(
  h: Html.H<M>,
  opts: {
    readonly name: string;
    readonly status: Participant["topics"][number];
    readonly until: Date | null;
    readonly now: Date;
  },
) => {
  const { name, status, until, now } = opts;
  const frame = emptyFrames[status];

  return h.div
    .class("flex min-h-0 flex-1 flex-col gap-3")
    .children(
      h.div
        .class(
          `flex min-h-[24rem] flex-1 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-6 py-12 text-center md:min-h-[30rem] ${frame.className}`,
        )
        .children(
          frame.icon(h, { size: 22, stroke: 1.65 }),
          h.span.class("text-sm font-medium").children(singleEmptyLabels[status]),
          status === "open" && until && until > now
            ? h.span.class("text-xs font-normal text-muted-foreground").children(timeLeft(until, now))
            : null,
        ),
      h.div
        .class("px-0.5 text-[13.5px]")
        .children(h.span.class("block truncate font-medium text-muted-foreground").children(name)),
    );
};

// Image-only zoom dialog for single-topic events, since EXIF and checks already live in the docked rail.
export const SinglePhotoZoom = <M>(
  h: Html.H<M>,
  opts: {
    readonly viewing: Viewing | null;
    readonly open: boolean;
    readonly onOpenChange: (open: boolean) => M;
  },
) => {
  const { viewing, open, onOpenChange } = opts;
  const photoUrl = viewing ? viewUrlOf(viewing.submission) : null;

  return Dialog(h, {
    key: "single-photo-zoom-dialog",
    props: { open },
    onEmit: {
      RequestedOpen: () => onOpenChange(true),
      RequestedClose: () => onOpenChange(false),
      Settled: () => undefined,
    },
    view: (dialog) =>
      h.div.style({ display: "contents" }).children(
        dialog.portal(h.div)?.children(
          dialog.backdrop(
            h.div.attr("data-slot", "dialog-backdrop").class("fixed inset-0 z-50 bg-black/70 backdrop-blur-xs"),
          ),
          dialog
            .viewport(h.div.class("fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4 md:p-8"))
            .children(
              dialog
                .popup(
                  h.div
                    .attr("data-slot", "dialog-content")
                    .class(
                      "relative flex w-fit max-w-[min(80rem,calc(100%-2rem))] flex-col items-center justify-center rounded-lg border-0 bg-transparent p-0 focus-visible:outline-none",
                    )
                    .style({ margin: "auto", maxHeight: "calc(100dvh - 2rem)", boxShadow: "none" }),
                )
                .children(
                  viewing
                    ? [
                        dialog.title(h.h2.class("sr-only")).children(viewing.name),
                        dialog
                          .description(h.p.class("sr-only"))
                          .children("Full-size photo preview. Press Esc to close."),
                        photoUrl !== null
                          ? h.img
                              .attr("src", photoUrl)
                              .attr("alt", viewing.name)
                              .class(
                                "max-h-[calc(100dvh-4rem)] max-w-full rounded-lg bg-muted object-contain shadow-[0_24px_64px_-16px_rgb(0_0_0/0.55)]",
                              )
                          : h.div
                              .class("flex h-64 w-80 items-center justify-center rounded-lg bg-card")
                              .children(MissingPhoto(h, "Photo file unavailable")),
                        UiButton(h, {
                          variant: "raised",
                          class: "absolute top-3 right-3 size-9 rounded-full",
                          "aria-label": "Close photo",
                          onClick: onOpenChange(false),
                          children: IconX(h, { size: 16 }),
                        }),
                      ]
                    : null,
                ),
            ),
        ),
      ),
  });
};

// One photo at full size, with keyboard stepping, EXIF breakdown, and inline check resolution.
export const PhotoView = <M>(
  h: Html.H<M>,
  opts: {
    readonly viewing: Viewing | null;
    readonly open: boolean;
    readonly currentIndex: number;
    readonly total: number;
    readonly onOpenChange: (open: boolean) => M;
    readonly onStep?: ((delta: -1 | 1) => M) | undefined;
    readonly issues?: ReadonlyArray<PhotoIssue> | undefined;
    readonly canOverrule: boolean;
    readonly overruling: boolean;
    readonly onOverrule: (findingId: string, overruled: boolean) => M;
    readonly timeZone: string;
  },
) => {
  const { viewing, open, currentIndex, total, onOpenChange, onStep, canOverrule, overruling, onOverrule, timeZone } =
    opts;

  const issues = opts.issues ?? [];
  const openIssues = issues.filter((issue) => !issue.overruled);
  const overruledIssues = issues.filter((issue) => issue.overruled);
  const exif = viewing ? exifFor(viewing.submission) : null;
  const photoUrl = viewing ? viewUrlOf(viewing.submission) : null;
  const canStep = total > 1 && onStep !== undefined;

  return Dialog(h, {
    key: "photo-view-dialog",
    props: { open },
    onEmit: {
      RequestedOpen: () => onOpenChange(true),
      RequestedClose: () => onOpenChange(false),
      Settled: () => undefined,
    },
    view: (dialog) =>
      h.div.style({ display: "contents" }).children(
        dialog.portal(h.div)?.children(
          dialog.backdrop(
            h.div.attr("data-slot", "dialog-backdrop").class("fixed inset-0 z-50 bg-black/55 backdrop-blur-xs"),
          ),
          dialog
            .viewport(h.div.class("fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4 md:p-6"))
            .children(
              dialog
                .popup(
                  h.div
                    .attr("data-slot", "dialog-content")
                    .class(
                      "relative w-[min(64rem,calc(100%-1rem))] overflow-hidden rounded-2xl border border-border bg-card p-0 text-foreground",
                    )
                    .style({ margin: "auto", maxHeight: "calc(100dvh - 3rem)" }),
                )
                .children(
                  viewing && exif
                    ? h.div.class("grid md:grid-cols-[minmax(0,1fr)_18rem]").children(
                        h.div
                          .class(
                            "relative flex min-h-80 items-center justify-center bg-muted/65 px-14 py-7 md:min-h-[28rem]",
                          )
                          .children(
                            photoUrl !== null
                              ? h.img
                                  .attr("src", photoUrl)
                                  .attr("alt", viewing.name)
                                  .class(
                                    "max-h-[72dvh] max-w-full rounded-[5px] bg-muted object-contain shadow-[0_12px_32px_-10px_rgb(0_0_0/0.28)]",
                                  )
                              : MissingPhoto(h, "Photo file unavailable"),
                            canStep
                              ? UiButton(h, {
                                  variant: "raised",
                                  class: "absolute top-1/2 left-3 size-8.5 -translate-y-1/2",
                                  "aria-label": "Previous photo",
                                  onClick: onStep(-1),
                                  children: IconChevronLeft(h, { size: 16 }),
                                })
                              : null,
                            canStep
                              ? UiButton(h, {
                                  variant: "raised",
                                  class: "absolute top-1/2 right-3 size-8.5 -translate-y-1/2",
                                  "aria-label": "Next photo",
                                  onClick: onStep(1),
                                  children: IconChevronRight(h, { size: 16 }),
                                })
                              : null,
                          ),
                        h.div
                          .class("flex flex-col gap-4 border-t border-border bg-card p-5 md:border-t-0 md:border-s")
                          .children(
                            h.div.class("flex items-start justify-between gap-3").children(
                              h.div
                                .class("flex min-w-0 flex-col gap-0.5")
                                .children(
                                  h.span
                                    .class("font-mono text-[11.5px] text-muted-foreground")
                                    .children(
                                      total > 1
                                        ? `${padded(viewing.position)} · ${currentIndex + 1} of ${total}`
                                        : padded(viewing.position),
                                    ),
                                  dialog
                                    .title(h.h2.attr("data-slot", "dialog-title").class("text-base font-semibold"))
                                    .children(viewing.name),
                                  dialog
                                    .description(
                                      h.p
                                        .attr("data-slot", "dialog-description")
                                        .class("text-xs text-muted-foreground"),
                                    )
                                    .children(`Submitted ${formatIn(viewing.submission.created_at, timeZone)}`),
                                ),
                              UiButton(h, {
                                variant: "ghost",
                                class: "-me-1.5 -mt-1 size-8 shrink-0",
                                "aria-label": "Close photo",
                                onClick: onOpenChange(false),
                                children: IconX(h, { size: 16 }),
                              }),
                            ),
                            openIssues.length > 0
                              ? h.div
                                  .class(
                                    "flex flex-col gap-2 rounded-lg border border-golden-hour/28 bg-golden-hour/8 p-3",
                                  )
                                  .children(
                                    ...openIssues.map((issue) =>
                                      h.div
                                        .key(issue.id)
                                        .class("flex flex-col gap-2")
                                        .children(
                                          h.span
                                            .class("flex items-start gap-1.5 text-xs font-medium text-golden-hour-ink")
                                            .children(
                                              IconAlertTriangle(h, { size: 13, stroke: 2.3, class: "mt-0.5 shrink-0" }),
                                              issue.text,
                                            ),
                                          canOverrule
                                            ? UiButton(h, {
                                                variant: "raised",
                                                class: "h-6.5 self-start px-2.5 text-xs",
                                                disabled: overruling,
                                                onClick: onOverrule(issue.id, true),
                                                children: "Accept check",
                                              })
                                            : null,
                                        ),
                                    ),
                                  )
                              : null,
                            overruledIssues.length > 0
                              ? h.div.class("flex flex-col gap-1.5 rounded-lg bg-muted/65 px-3 py-2 text-xs").children(
                                  ...overruledIssues.map((issue) =>
                                    h.div
                                      .key(issue.id)
                                      .class("flex items-center justify-between gap-2 text-muted-foreground")
                                      .children(
                                        h.span.class("min-w-0 truncate line-through").children(issue.text),
                                        canOverrule
                                          ? UiButton(h, {
                                              variant: "ghost",
                                              class: "h-6 shrink-0 px-2 text-xs",
                                              disabled: overruling,
                                              onClick: onOverrule(issue.id, false),
                                              children: "Undo",
                                            })
                                          : null,
                                      ),
                                  ),
                                )
                              : null,
                            ExifDetails(h, { exif, timeZone, layout: "dialog" }),
                            canStep
                              ? h.p
                                  .class("mt-auto text-[11.5px] text-muted-foreground max-md:hidden")
                                  .children("Use ← / → to step photos · Esc to close")
                              : null,
                          ),
                      )
                    : null,
                ),
            ),
        ),
      ),
  });
};
