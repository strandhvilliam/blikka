import type * as Html from "effect/ui/html/Html";
import { m } from "@/paraglide/messages.js";
import { type BallotEntry, coverPhoto, padEntry } from "../BallotView.logic.ts";

export const entryLabelText = (entry: BallotEntry, isSeries: boolean): string => {
  if (isSeries) {
    return `${m.vote_entry({ n: entry.number })} · ${m.vote_series_photos({ count: entry.photos.length })}`;
  }

  const photo = coverPhoto(entry);

  return photo ? `${m.vote_entry({ n: entry.number })} · ${photo.topic_name}` : m.vote_entry({ n: entry.number });
};

export const entryMetaText = (entry: BallotEntry, isSeries: boolean): string => {
  if (isSeries) {
    return m.vote_series_photos({ count: entry.photos.length });
  }

  const photo = coverPhoto(entry);

  return photo ? `${photo.topic_position}. ${photo.topic_name}` : "";
};

export const EntryBadge = <M>(
  h: Html.H<M>,
  opts: {
    readonly entry: BallotEntry;
    readonly isSeries?: boolean | undefined;
    readonly dark?: boolean | undefined;
  },
) => {
  const isSeries = Boolean(opts.isSeries);
  const dark = Boolean(opts.dark);
  const detail = entryMetaText(opts.entry, isSeries);

  return h.span
    .class(
      `inline-flex items-center gap-1.5 font-mono text-xs font-medium tabular-nums ${
        dark ? "text-white" : "text-foreground"
      }`,
    )
    .children(
      h.span(`#${padEntry(opts.entry.number)}`),
      detail
        ? [
            h.span
              .attr("aria-hidden", "true")
              .class(dark ? "text-white/35" : "text-muted-foreground/45")
              .children("·"),
            h.span.class(`truncate font-sans ${dark ? "text-white/75" : "text-muted-foreground"}`).children(detail),
          ]
        : null,
    );
};
