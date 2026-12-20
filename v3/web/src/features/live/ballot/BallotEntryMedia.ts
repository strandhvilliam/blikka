import type * as Html from "effect/ui/html/Html";
import { IconPhoto } from "@/components/icons.ts";
import { type BallotEntry, contactSheetGrid, entryImageUrl, padEntry, photoMediaUrl } from "../BallotView.logic.ts";
import { entryLabelText } from "./EntryBadge.ts";

const EmptyPhotoFrame = <M>(
  h: Html.H<M>,
  opts: { readonly className: string; readonly iconSize?: number | undefined; readonly label?: string | undefined },
) =>
  h.div
    .class(`flex flex-col items-center justify-center gap-1.5 bg-white/[0.04] text-white/35 ${opts.className}`)
    .children(
      IconPhoto(h, { size: opts.iconSize ?? 18 }),
      opts.label ? h.span.class("font-mono text-[0.6875rem] tabular-nums").children(opts.label) : null,
    );

export const BallotEntryThumbnail = <M>(
  h: Html.H<M>,
  opts: {
    readonly entry: BallotEntry;
    readonly isSeries: boolean;
    readonly className: string;
    readonly iconSize?: number | undefined;
  },
) => {
  const { entry, isSeries, className, iconSize = 14 } = opts;

  if (isSeries && entry.photos.length > 1) {
    const tiles = entry.photos.slice(0, 4);

    return h.div.class(`grid grid-cols-2 grid-rows-2 gap-px overflow-hidden bg-[#141412] ${className}`).children(
      ...tiles.map((photo) => {
        const url = photoMediaUrl(photo, "thumb");

        return url
          ? h.img
              .key(photo.submission_id)
              .attrs({ src: url, alt: "", loading: "lazy", decoding: "async" })
              .class("size-full object-cover")
          : h.div.key(photo.submission_id).class("bg-white/[0.05]");
      }),
    );
  }

  const src = entryImageUrl(entry, "thumb");

  if (!src) {
    return EmptyPhotoFrame(h, { className, iconSize });
  }

  return h.img
    .attrs({
      src,
      alt: entryLabelText(entry, isSeries),
      loading: "lazy",
      decoding: "async",
    })
    .class(className);
};

export const BallotSeriesContactSheet = <M>(
  h: Html.H<M>,
  opts: {
    readonly entry: BallotEntry;
    readonly size: "thumb" | "full";
    readonly className?: string | undefined;
    readonly style?: Record<string, string> | undefined;
    readonly onClick?: M | undefined;
  },
) => {
  const { entry, size, className = "", style, onClick } = opts;
  const isFull = size === "full";
  const { columns } = contactSheetGrid(entry.photos.length);

  let sheet = h.div
    .key(entry.id)
    .style(style ?? {})
    .class(
      `flex flex-col overflow-hidden rounded-lg bg-[#141412] ring-1 ring-white/10 ${
        isFull ? "max-h-full w-full max-w-5xl p-4 sm:p-5" : "size-full p-2"
      } ${className}`,
    );

  if (onClick !== undefined) {
    sheet = sheet.on("click", onClick);
  }

  return sheet.children(
    isFull
      ? h.div
          .class(
            "mb-3 flex items-center justify-between gap-2 font-mono text-[0.6875rem] tracking-[0.1em] text-white/55 uppercase",
          )
          .children(
            h.span(`#${padEntry(entry.number)}`),
            h.span(`${entry.photos.length} ${entry.photos.length === 1 ? "frame" : "frames"}`),
          )
      : null,
    h.div
      .style({ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` })
      .class(`grid min-h-0 flex-1 ${isFull ? "gap-3" : "gap-1"}`)
      .children(
        ...entry.photos.map((photo) => {
          const url = photoMediaUrl(photo, isFull && entry.photos.length <= 4 ? "full" : "thumb");

          return h.div
            .key(photo.submission_id)
            .class("flex min-h-0 flex-col gap-1")
            .children(
              h.div
                .class("relative aspect-[4/3] w-full overflow-hidden rounded bg-white/[0.04] ring-1 ring-white/10")
                .children(
                  url
                    ? h.img
                        .attrs({
                          src: url,
                          alt: photo.topic_name,
                          loading: isFull ? "eager" : "lazy",
                          decoding: "async",
                        })
                        .class("size-full object-cover")
                    : EmptyPhotoFrame(h, { className: "size-full", iconSize: isFull ? 18 : 12 }),
                ),
              isFull
                ? h.div
                    .class("flex min-w-0 items-baseline gap-1.5 text-[0.6875rem] leading-tight")
                    .children(
                      h.span
                        .class("shrink-0 font-mono text-white/40 tabular-nums")
                        .children(padEntry(photo.topic_position)),
                      h.span.class("truncate text-white/80").children(photo.topic_name),
                    )
                : null,
            );
        }),
      ),
  );
};

export const BallotEntryStageMedia = <M>(
  h: Html.H<M>,
  opts: {
    readonly entry: BallotEntry;
    readonly isSeries: boolean;
    readonly size: "thumb" | "full";
    readonly imgClass: string;
    readonly emptyClass?: string | undefined;
    readonly imgAttrs?: Record<string, string> | undefined;
    readonly style?: Record<string, string> | undefined;
    readonly onClick?: M | undefined;
  },
) => {
  const { entry, isSeries, size, imgClass, emptyClass, imgAttrs, style, onClick } = opts;

  if (isSeries && entry.photos.length > 1) {
    return BallotSeriesContactSheet(h, {
      entry,
      size,
      className: onClick !== undefined ? "cursor-zoom-in" : "",
      style,
      onClick,
    });
  }

  const src = entryImageUrl(entry, size);

  if (!src) {
    return EmptyPhotoFrame(h, {
      className: emptyClass ?? "aspect-[4/3] w-full max-w-md rounded-xl",
      iconSize: 28,
      label: `#${padEntry(entry.number)}`,
    });
  }

  let img = h.img
    .key(entry.id)
    .attrs({
      src,
      alt: entryLabelText(entry, isSeries),
      ...imgAttrs,
    })
    .class(imgClass);

  if (style) {
    img = img.style(style);
  }

  if (onClick !== undefined) {
    img = img.on("click", onClick);
  }

  return img;
};
