import {
  IconBookmark,
  IconBookmarkFilled,
  IconCheck,
  IconCrown,
  IconCrownFilled,
  IconMessage,
  IconStar,
  IconStarFilled,
} from "@tabler/icons-react";
import { Button } from "@ui-sdk/react/button";
import { Rating, RatingItem } from "@ui-sdk/react/rating";
import { Textarea } from "@ui-sdk/react/textarea";
import { Toggle } from "@ui-sdk/react/toggle";
import { useEffect, useRef, useState } from "react";
import type { BallotVote } from "@/api/ballots.ts";
import type { RoundRules } from "@/api/rounds.ts";
import { m } from "@/paraglide/messages.js";
import { type BallotEntry, coverPhoto, isSinglePick, padEntry } from "./BallotView.logic.ts";

export function ScoreControl({
  entry,
  scale,
  value,
  favoriteAllowed = false,
  isFavorite = false,
  saved = false,
  disabled,
  dark = false,
  compact = false,
  onChange,
  onToggleFavorite,
  onToggleSaved,
}: {
  entry: BallotEntry;
  scale: 5 | 10;
  value: number | null;
  favoriteAllowed?: boolean;
  isFavorite?: boolean;
  saved?: boolean;
  disabled: boolean;
  dark?: boolean;
  compact?: boolean;
  onChange: (next: number | null) => void;
  onToggleFavorite?: (next: boolean) => void;
  onToggleSaved?: () => void;
}) {
  const label = m.vote_entry({ n: entry.number });

  const favoriteButton =
    favoriteAllowed && onToggleFavorite ? (
      <Toggle
        aria-label={m.vote_favorite_for({ entry: label })}
        title={isFavorite ? m.vote_favorite_marked() : m.vote_mark_favorite()}
        pressed={isFavorite}
        disabled={disabled || value === null}
        onPressedChange={onToggleFavorite}
        className={`inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-[scale,background-color,border-color,color] delay-0 duration-120 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[background-color,border-color,color] disabled:opacity-40 ${
          dark
            ? isFavorite
              ? "border-golden-hour bg-golden-hour text-black"
              : "border-white/20 bg-white/10 text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/18"
            : isFavorite
              ? "border-golden-hour/50 bg-golden-hour/15 text-golden-hour-ink"
              : "border-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted"
        }`}
      >
        {isFavorite ? (
          <IconCrownFilled aria-hidden size={15} className={dark ? "text-black" : "text-golden-hour"} />
        ) : (
          <IconCrown aria-hidden size={15} />
        )}
        <span>{isFavorite ? m.vote_favorite_marked() : m.vote_mark_favorite()}</span>
      </Toggle>
    ) : null;

  const bookmarkButton =
    onToggleSaved && !disabled ? (
      <Toggle
        aria-label={m.vote_save_for({ entry: label })}
        title={saved ? m.vote_saved_maybe() : m.vote_save_maybe()}
        pressed={saved}
        onPressedChange={onToggleSaved}
        className={`inline-flex size-9! shrink-0 items-center justify-center rounded-full border p-0! transition-[scale,background-color,border-color,color] delay-0 duration-120 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[background-color,border-color,color] ${
          dark
            ? saved
              ? "border-white bg-white text-black"
              : "border-white/20 bg-white/10 text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/18"
            : saved
              ? "border-blue-hour/40 bg-blue-hour/12 text-blue-hour-ink"
              : "border-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted"
        }`}
      >
        {saved ? <IconBookmarkFilled aria-hidden size={16} /> : <IconBookmark aria-hidden size={16} />}
      </Toggle>
    ) : null;

  if (scale === 10) {
    return (
      <div className="flex flex-col gap-2">
        <Rating
          aria-label={m.vote_rating_for({ entry: label })}
          max={10}
          value={value}
          deselectable
          disabled={disabled}
          getValueLabel={(score, max) => m.vote_score_of({ value: score, scale: max })}
          onValueChange={(next) => onChange(next)}
          className={`grid! w-full gap-1.5 ${compact ? "grid-cols-5 sm:grid-cols-10" : "grid-cols-5"}`}
        >
          <RatingItem className="block! h-10! w-full! before:content-none!">
            {({ index, checked, highlighted }) => {
              const active = checked || highlighted;
              const filled = value !== null && index <= value;

              const surface = dark
                ? active
                  ? "border-golden-hour bg-golden-hour text-black"
                  : filled
                    ? "border-golden-hour/40 bg-golden-hour/20 text-white"
                    : "border-white/15 bg-white/8 text-white/75 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/15"
                : active
                  ? "border-foreground bg-foreground text-background"
                  : filled
                    ? "border-golden-hour/40 bg-golden-hour/14 text-golden-hour-ink"
                    : "border-border bg-muted/60 text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:border-foreground/30";

              return (
                <span
                  aria-hidden
                  className={`flex h-10 w-full items-center justify-center rounded-xl border font-mono text-sm font-medium tabular-nums transition-[background-color,border-color,color,scale] duration-120 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,border-color,color] ${surface}`}
                >
                  {index}
                </span>
              );
            }}
          </RatingItem>
        </Rating>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className={`font-mono tabular-nums ${dark ? "text-white/70" : "text-muted-foreground"}`}>
            {value !== null ? m.vote_score_of({ value, scale }) : m.vote_unrated()}
          </span>
          <div className="flex items-center gap-2">
            {value !== null && !disabled && (
              <button
                type="button"
                onClick={() => onChange(null)}
                className={`rounded-full px-2 py-0.5 text-xs font-medium transition-colors duration-150 ease-(--ease-snappy) ${
                  dark
                    ? "text-white/60 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                    : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground"
                }`}
              >
                {m.vote_clear_rating()}
              </button>
            )}
            {favoriteButton}
            {bookmarkButton}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Rating
        aria-label={m.vote_rating_for({ entry: label })}
        max={5}
        value={value}
        deselectable
        disabled={disabled}
        getValueLabel={(score, max) => m.vote_score_of({ value: score, scale: max })}
        onValueChange={(next) => onChange(next)}
        className="flex items-center gap-0.5"
      >
        <RatingItem className="flex! size-10! items-center justify-center rounded-full transition-[scale,background-color] delay-0 duration-140 ease-(--ease-snappy) before:content-none! motion-safe:active:scale-[0.95] motion-reduce:transition-[background-color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-foreground/6">
          {({ fill, highlighted }) => {
            const lit = fill === 1 || highlighted;

            return (
              <span aria-hidden className="flex items-center justify-center">
                {lit ? (
                  <IconStarFilled size={26} className="text-golden-hour" />
                ) : (
                  <IconStar size={26} stroke={1.6} className={dark ? "text-white/35" : "text-muted-foreground/45"} />
                )}
              </span>
            );
          }}
        </RatingItem>
      </Rating>
      <div className="flex items-center gap-2">
        <span className={`font-mono text-xs tabular-nums ${dark ? "text-white/70" : "text-muted-foreground"}`}>
          {value !== null ? m.vote_score_of({ value, scale }) : m.vote_unrated()}
        </span>
        {value !== null && !disabled && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className={`rounded-full px-2 py-0.5 text-xs font-medium transition-colors duration-150 ease-(--ease-snappy) ${
              dark
                ? "text-white/60 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground"
            }`}
          >
            {m.vote_clear_rating()}
          </button>
        )}
        {favoriteButton}
        {bookmarkButton}
      </div>
    </div>
  );
}

export function PickControl({
  entry,
  rules,
  vote,
  votedCount,
  saved,
  disabled,
  dark = false,
  isSeries = false,
  onPick,
  onUnpick,
  onToggleFavorite,
  onToggleSaved,
  onRequestSingleSubmit,
}: {
  entry: BallotEntry;
  rules: Extract<RoundRules, { method: "pick" }>;
  vote: BallotVote | undefined;
  votedCount: number;
  saved: boolean;
  disabled: boolean;
  dark?: boolean;
  isSeries?: boolean;
  onPick: () => void;
  onUnpick: () => void;
  onToggleFavorite: (next: boolean) => void;
  onToggleSaved: () => void;
  onRequestSingleSubmit?: () => void;
}) {
  const label = m.vote_entry({ n: entry.number });
  const picked = vote !== undefined;
  const isFavorite = vote?.favorite === true;
  const single = isSinglePick(rules);
  const full = !single && !picked && votedCount >= rules.max_votes;
  const chooseLabel = isSeries ? m.vote_choose_series() : m.vote_choose_photo();
  const chosenLabel = isSeries ? m.vote_chosen_series() : m.vote_chosen_photo();

  if (single) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {!disabled && (
          <Toggle
            aria-label={m.vote_save_for({ entry: label })}
            title={saved ? m.vote_saved_maybe() : m.vote_save_maybe()}
            pressed={saved}
            onPressedChange={onToggleSaved}
            // size-11! p-0! overrides web.css's 2rem icon-only toggle width; delay-0 clears its 0.3s filter delay.
            className={`inline-flex size-11! shrink-0 items-center justify-center rounded-full border p-0! transition-[scale,background-color,border-color,color] delay-0 duration-120 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[background-color,border-color,color] ${
              dark
                ? saved
                  ? "border-white bg-white text-black"
                  : "border-white/20 bg-white/10 text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/18"
                : saved
                  ? "border-blue-hour/40 bg-blue-hour/12 text-blue-hour-ink"
                  : "border-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted"
            }`}
          >
            {saved ? <IconBookmarkFilled aria-hidden size={18} /> : <IconBookmark aria-hidden size={18} />}
          </Toggle>
        )}
        {onRequestSingleSubmit && !disabled ? (
          <Button data-variant="solid" className="h-11 min-w-0 flex-1 gap-2 text-sm" onClick={onRequestSingleSubmit}>
            <span className="truncate">{chooseLabel}</span>
          </Button>
        ) : (
          <Toggle
            pressed={picked}
            disabled={disabled}
            onPressedChange={(next) => (next ? onPick() : onUnpick())}
            className={`inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full border px-4 text-sm font-medium transition-[scale,background-color,border-color,color] delay-0 duration-120 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,border-color,color] ${
              dark
                ? picked
                  ? "border-white bg-white text-black"
                  : "border-white/20 bg-white/10 text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/18"
                : picked
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted"
            }`}
          >
            {picked && <IconCheck aria-hidden size={17} stroke={2.4} />}
            <span>{picked ? chosenLabel : chooseLabel}</span>
          </Toggle>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {!disabled && (
          <Toggle
            aria-label={m.vote_save_for({ entry: label })}
            title={saved ? m.vote_saved_maybe() : m.vote_save_maybe()}
            pressed={saved}
            onPressedChange={onToggleSaved}
            className={`inline-flex size-11! shrink-0 items-center justify-center rounded-full border p-0! transition-[scale,background-color,border-color,color] delay-0 duration-120 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[background-color,border-color,color] ${
              dark
                ? saved
                  ? "border-white bg-white text-black"
                  : "border-white/20 bg-white/10 text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/18"
                : saved
                  ? "border-blue-hour/40 bg-blue-hour/12 text-blue-hour-ink"
                  : "border-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted"
            }`}
          >
            {saved ? <IconBookmarkFilled aria-hidden size={18} /> : <IconBookmark aria-hidden size={18} />}
          </Toggle>
        )}
        <Toggle
          pressed={picked}
          disabled={disabled || full}
          onPressedChange={(next) => (next ? onPick() : onUnpick())}
          className={`inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full border px-4 text-sm font-medium transition-[scale,background-color,border-color,color] delay-0 duration-120 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,border-color,color] disabled:opacity-45 ${
            dark
              ? picked
                ? "border-white bg-white text-black"
                : "border-white/20 bg-white/10 text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/18"
              : picked
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted"
          }`}
        >
          {picked && <IconCheck aria-hidden size={16} stroke={2.5} />}
          <span>{picked ? m.vote_picked() : m.vote_pick()}</span>
        </Toggle>

        {rules.favorite && (
          <Toggle
            pressed={isFavorite}
            disabled={disabled || (!picked && full)}
            onPressedChange={(next) => onToggleFavorite(next)}
            className={`inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-[scale,background-color,border-color,color] delay-0 duration-120 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,border-color,color] disabled:opacity-45 ${
              dark
                ? isFavorite
                  ? "border-golden-hour bg-golden-hour text-black"
                  : "border-white/20 bg-white/10 text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/18"
                : isFavorite
                  ? "border-golden-hour/50 bg-golden-hour/15 text-golden-hour-ink"
                  : "border-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted"
            }`}
          >
            {isFavorite ? (
              <IconStarFilled aria-hidden size={16} className={dark ? "text-black" : "text-golden-hour"} />
            ) : (
              <IconStar aria-hidden size={16} />
            )}
            <span>{isFavorite ? m.vote_favorite_marked() : m.vote_mark_favorite()}</span>
          </Toggle>
        )}
      </div>

      {full && !disabled && (
        <p className={`text-xs ${dark ? "text-white/65" : "text-muted-foreground"}`}>
          {m.vote_limit_full_hint({ max: rules.max_votes })}
        </p>
      )}
    </div>
  );
}

export function NoteField({
  entryId,
  rules,
  vote,
  locked,
  dark = false,
  onSaveNote,
}: {
  entryId: string;
  rules: RoundRules;
  vote: BallotVote | undefined;
  locked: boolean;
  dark?: boolean;
  onSaveNote: (note: string | null) => void;
}) {
  const serverNote = vote?.note ?? "";
  const [draft, setDraft] = useState(serverNote);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [syncedEntry, setSyncedEntry] = useState(entryId);
  const [syncedServer, setSyncedServer] = useState(serverNote);
  const timerRef = useRef<number | null>(null);

  if (syncedEntry !== entryId) {
    setSyncedEntry(entryId);
    setSyncedServer(serverNote);
    setDraft(serverNote);
    setStatus("idle");
  } else if (syncedServer !== serverNote) {
    setSyncedServer(serverNote);

    if (status !== "saving") {
      setDraft(serverNote);
    }
  }

  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    },
    [],
  );

  const canWriteNote = !locked && vote !== undefined;

  const commit = (text: string) => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const trimmed = text.trim();

    if (trimmed === (vote?.note ?? "").trim()) {
      setStatus("idle");

      return;
    }

    onSaveNote(trimmed.length > 0 ? text : null);
    setStatus("saved");
  };

  const handleChange = (next: string) => {
    setDraft(next);
    setStatus("saving");

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      commit(next);
    }, 700);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span
          className={`flex items-center gap-1.5 text-xs font-medium ${dark ? "text-white/65" : "text-muted-foreground"}`}
        >
          <IconMessage aria-hidden size={14} />
          {m.vote_note_label()}
        </span>
        {status !== "idle" && canWriteNote && (
          <span className={`font-mono text-[0.6875rem] ${dark ? "text-white/55" : "text-muted-foreground"}`}>
            {status === "saving" ? m.vote_note_saving() : m.vote_note_saved()}
          </span>
        )}
      </div>

      {canWriteNote ? (
        <Textarea
          aria-label={m.vote_note_label()}
          autoResize
          maxLength={1000}
          placeholder={m.vote_note_placeholder()}
          value={draft}
          onValueChange={handleChange}
          onBlur={() => commit(draft)}
          className={`min-h-24 max-h-48 resize-none rounded-xl text-sm ${
            dark ? "border-white/15! bg-white/[0.06]! text-white! placeholder:text-white/35!" : ""
          }`}
        />
      ) : locked ? (
        draft ? (
          <p
            className={`rounded-xl px-3 py-2.5 text-sm whitespace-pre-wrap ${
              dark ? "bg-white/[0.06] text-white/90" : "bg-muted/60 text-foreground"
            }`}
          >
            {draft}
          </p>
        ) : null
      ) : (
        <p
          className={`rounded-xl border border-dashed px-3 py-3 text-xs ${
            dark ? "border-white/14 bg-white/[0.03] text-white/55" : "border-border bg-muted/35 text-muted-foreground"
          }`}
        >
          {rules.method === "rating" ? m.vote_note_rate_first() : m.vote_note_pick_first()}
        </p>
      )}
    </div>
  );
}

export function entryLabelText(entry: BallotEntry, isSeries: boolean): string {
  if (isSeries) {
    return `${m.vote_entry({ n: entry.number })} · ${m.vote_series_photos({ count: entry.photos.length })}`;
  }

  const photo = coverPhoto(entry);

  return photo ? `${m.vote_entry({ n: entry.number })} · ${photo.topic_name}` : m.vote_entry({ n: entry.number });
}

export function entryMetaText(entry: BallotEntry, isSeries: boolean): string {
  if (isSeries) {
    return m.vote_series_photos({ count: entry.photos.length });
  }

  const photo = coverPhoto(entry);

  return photo ? `${photo.topic_position}. ${photo.topic_name}` : "";
}

export function EntryBadge({
  entry,
  isSeries = false,
  dark = false,
}: {
  entry: BallotEntry;
  isSeries?: boolean;
  dark?: boolean;
}) {
  const detail = entryMetaText(entry, isSeries);

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-xs font-medium tabular-nums ${
        dark ? "text-white" : "text-foreground"
      }`}
    >
      <span>#{padEntry(entry.number)}</span>
      {detail && (
        <>
          <span aria-hidden className={dark ? "text-white/35" : "text-muted-foreground/45"}>
            ·
          </span>
          <span className={`truncate font-sans ${dark ? "text-white/75" : "text-muted-foreground"}`}>{detail}</span>
        </>
      )}
    </span>
  );
}
