import type * as Html from "effect/ui/html/Html";
import { Dialog } from "effect/ui/kit";
import type { Participant } from "@/api/participants.ts";
import { IconAlertTriangle, IconClock, IconLock, IconPhotoOff, type IconRenderer } from "@/components/icons.ts";
import { StatusPill } from "@/components/StatusPill.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { position as padded } from "@/lib/format.ts";
import { clock, formatIn } from "@/lib/timeZone.ts";
import { exifFor, type Viewing } from "./exif.ts";

const Caption = <M>(
  h: Html.H<M>,
  opts: {
    readonly position: number;
    readonly name: string;
    readonly children?: UiChild<M> | undefined;
  },
) =>
  h.span
    .class("flex min-w-0 items-baseline gap-2 text-sm")
    .children(
      h.span.class("shrink-0 font-mono text-xs text-muted-foreground").children(padded(opts.position)),
      h.span.class("min-w-0 flex-1 truncate font-medium").children(opts.name),
      opts.children ?? null,
    );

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

  return h.button
    .attr("type", "button")
    .on("click", onOpen)
    .class(
      "group flex w-full min-w-0 cursor-pointer flex-col gap-2 rounded-lg text-start transition-[scale] duration-150 ease-out focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-ring)] active:scale-[0.98]",
    )
    .children(
      h.span.class("relative block aspect-[4/3] overflow-hidden rounded-lg bg-muted").children(
        // shortcut: a seeded stock photo stands in for the upload, until submissions carry an image key
        h.img
          .attr("src", `https://picsum.photos/seed/${submission.id}/800/600`)
          .attr("alt", name)
          .attr("loading", "lazy")
          .attr("decoding", "async")
          .class("size-full object-cover transition-opacity duration-150 ease-out group-hover:opacity-90"),
        flag
          ? h.span
              .attr("title", flag)
              .class(
                "absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-golden-hour text-white shadow-sm",
              )
              .children(IconAlertTriangle(h, { size: 13, stroke: 2.5 }), h.span.class("sr-only").children(flag))
          : null,
      ),
      h.span.class("flex flex-col gap-0.5").children(
        Caption(h, {
          position,
          name,
          children: h.time
            .attr("datetime", submission.created_at)
            .class("shrink-0 font-mono text-xs text-muted-foreground")
            .children(clock(submission.created_at, timeZone)),
        }),
        h.span
          .class("truncate text-xs text-muted-foreground")
          .children(
            exif.hasExif
              ? [
                  exif.focal !== null ? `${exif.focal}mm` : "—",
                  exif.aperture !== null ? `f/${exif.aperture}` : "f/—",
                  exif.shutter ?? "—",
                  exif.iso !== null ? `ISO ${exif.iso}` : "ISO —",
                ].join(" · ")
              : "No EXIF data",
          ),
      ),
    );
};

const timeLeft = (until: Date, now: Date) => {
  const minutes = Math.max(0, Math.ceil((until.getTime() - now.getTime()) / 60_000));

  return minutes < 60 ? `${minutes} min left` : `${Math.floor(minutes / 60)} h ${minutes % 60} min left`;
};

// Where a topic has no photo, the frame says why, in the colors the topic bar on the list uses.
const emptyFrames: Readonly<
  Record<
    Participant["topics"][number],
    { readonly label: string; readonly icon: IconRenderer; readonly className: string }
  >
> = {
  open: { label: "Open", icon: IconClock, className: "border-blue-hour/50 bg-blue-hour/6 text-blue-hour-ink" },
  locked: { label: "Not open yet", icon: IconLock, className: "border-border text-muted-foreground" },
  missed: { label: "Missed", icon: IconPhotoOff, className: "border-burn/40 bg-burn/6 text-burn" },
  done: { label: "No photo", icon: IconPhotoOff, className: "border-border text-muted-foreground" },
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
    .class("flex w-full min-w-0 flex-col gap-2")
    .children(
      h.div
        .class(
          `flex aspect-[4/3] flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed text-xs font-medium ${frame.className}`,
        )
        .children(
          frame.icon(h, { size: 18, stroke: 1.75 }),
          frame.label,
          status === "open" && until && until > now
            ? h.span.class("font-normal text-muted-foreground").children(timeLeft(until, now))
            : null,
        ),
      Caption(h, { position, name }),
    );
};

const detail = <M>(h: Html.H<M>, term: string, value: UiChild<M>) => [
  h.dt.class("text-muted-foreground").children(term),
  h.dd.class("text-end").children(value),
];

// One photo at full size, with the rest of its EXIF.
export const PhotoView = <M>(
  h: Html.H<M>,
  opts: {
    readonly viewing: Viewing | null;
    readonly open: boolean;
    readonly onOpenChange: (open: boolean) => M;
    readonly flags?: ReadonlyArray<string> | undefined;
    readonly timeZone: string;
  },
) => {
  const { viewing, open, onOpenChange, timeZone } = opts;
  const flags = opts.flags ?? [];
  const exif = viewing ? exifFor(viewing.submission) : null;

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
            h.div.attr("data-slot", "dialog-backdrop").class("fixed inset-0 z-50 bg-[var(--ui-overlay)]"),
          ),
          dialog
            .viewport(h.div.class("fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4"))
            .children(
              dialog
                .popup(
                  h.div
                    .attr("data-slot", "dialog-content")
                    .class(
                      "relative w-[min(64rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-border bg-card p-6 text-foreground",
                    ),
                )
                .children(
                  viewing && exif
                    ? h.div.class("grid gap-5 md:grid-cols-[minmax(0,1fr)_17rem]").children(
                        h.img
                          .attr("src", `https://picsum.photos/seed/${viewing.submission.id}/1600/1200`)
                          .attr("alt", viewing.name)
                          .class("max-h-[70dvh] w-full rounded-lg bg-muted object-contain"),
                        h.div.class("flex flex-col gap-4").children(
                          h.div
                            .class("flex flex-col gap-1")
                            .children(
                              dialog
                                .title(h.h2.attr("data-slot", "dialog-title").class("text-base font-semibold"))
                                .children(
                                  h.span
                                    .class("me-2 font-mono text-xs text-muted-foreground")
                                    .children(padded(viewing.position)),
                                  viewing.name,
                                ),
                              dialog
                                .description(
                                  h.p.attr("data-slot", "dialog-description").class("text-sm text-muted-foreground"),
                                )
                                .children(`Submitted ${formatIn(viewing.submission.created_at, timeZone)}`),
                            ),
                          flags.length > 0
                            ? h.div.class("flex flex-wrap gap-1.5").children(
                                ...flags.map((flag) =>
                                  StatusPill(h, {
                                    tone: "warning",
                                    class: "self-start",
                                    children: flag,
                                  }),
                                ),
                              )
                            : null,
                          h.dl
                            .class("grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm")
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
                              ...detail(h, "Focal length", exif.focal !== null ? `${exif.focal}mm` : "—"),
                              ...detail(h, "Aperture", exif.aperture !== null ? `f/${exif.aperture}` : "—"),
                              ...detail(h, "Shutter", exif.shutter ? `${exif.shutter} s` : "—"),
                              ...detail(h, "ISO", exif.iso !== null ? String(exif.iso) : "—"),
                              ...detail(h, "File", `${exif.format} · ${exif.size}`),
                            ),
                        ),
                      )
                    : null,
                ),
            ),
        ),
      ),
  });
};
