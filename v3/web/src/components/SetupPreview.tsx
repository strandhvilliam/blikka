import { IconLock } from "@tabler/icons-react";
import { Fragment, useState } from "react";
import type { Class } from "@/api/classes.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import type { Topic } from "@/api/topics.ts";
import { Counter } from "@/components/Counter.tsx";
import { type TopicOrder, topicOrder } from "@/components/TopicOrder.tsx";
import { type ReferenceFormat, type ReferenceMode, formatReference } from "@/lib/reference.ts";
import { slugOf } from "@/lib/slug.ts";
import { toWallClock } from "@/lib/timeZone.ts";
import { stamp } from "./SetupPreview.logic.ts";

export type SetupDraft = {
  name: string;
  topics: Array<{ key: string; name: string; opens: string; fresh?: boolean }>;
  order: TopicOrder;
  minutes: number | null;
  window: { opens: string; closes: string; byHand: boolean };
  timeZone: string;
  // An empty name draws a placeholder chip
  classes: Array<string>;
  divisions: Array<string>;
  numbers: ReferenceFormat & { mode: ReferenceMode };
  focus?: "name" | "topics" | "registration" | "submissions";
};

const pad = (n: number) => String(n).padStart(2, "0");

export const draftOf = (
  competition: Competition,
  topics: ReadonlyArray<Topic>,
  groups: { classes: ReadonlyArray<Class>; divisions: ReadonlyArray<Division> },
  order: TopicOrder = topicOrder(competition, topics),
): SetupDraft => {
  const wallClock = (iso: string | null) => (iso ? toWallClock(new Date(iso), competition.time_zone) : "");

  return {
    name: competition.name,
    topics: topics.map((topic) => ({ key: topic.id, name: topic.name, opens: wallClock(topic.opens_at) })),
    order,
    minutes: competition.minutes_per_topic,
    window: {
      opens: wallClock(competition.opens_at),
      closes: wallClock(competition.closes_at),
      byHand: false,
    },
    timeZone: competition.time_zone,
    classes: groups.classes.map((entry) => entry.name),
    divisions: groups.divisions.map((division) => division.name),
    numbers: {
      mode: competition.reference_mode,
      reference_prefix: competition.reference_prefix,
      reference_digits: competition.reference_digits,
    },
  };
};

const placeholders = ["w-2/5", "w-1/3", "w-1/4"];

const windowMode = (draft: SetupDraft) => (draft.window.byHand ? "by-hand" : draft.window.opens ? "dates" : "unset");

// What a step's choices change, apart from the topics, which animate on their own
const choices = (draft: SetupDraft) =>
  [draft.minutes, windowMode(draft), draft.classes.length, draft.divisions.length, draft.numbers.mode].join("|");

// Gaps shrink down the list so a long one still lands within 200ms
const wave = (index: number) => ({ transitionDelay: `${Math.min(200, Math.round(45 * Math.sqrt(index)))}ms` });

export function SetupPreview({ draft }: { draft: SetupDraft }) {
  const name = draft.name.trim();
  const topics = draft.topics.filter((topic) => topic.name.trim());
  const { opens, closes, byHand } = draft.window;
  const [first] = useState(draft);
  const [changed, setChanged] = useState({ order: false, any: false });
  const order = changed.order || draft.order !== first.order;
  const any = order || changed.any || choices(draft) !== choices(first);

  if (order !== changed.order || any !== changed.any) {
    setChanged({ order, any });
  }

  return (
    <div className="flex w-full max-w-sm flex-col gap-3">
      <p className="text-sm text-muted-foreground">Summary</p>
      <div
        data-slot="preview-card"
        data-changed={any || undefined}
        className="flex flex-col divide-y divide-border overflow-hidden rounded-[12px] border border-border bg-card"
      >
        <div data-focus={draft.focus === "name" || undefined} className="flex min-w-0 flex-col gap-1 px-6 py-5">
          <p
            className={`text-xl font-semibold tracking-[-0.02em] wrap-anywhere ${name ? "" : "text-muted-foreground"}`}
          >
            {name || "Your event"}
          </p>
          <p className="h-4 truncate font-mono text-xs text-muted-foreground">{name && `/e/${slugOf(name)}`}</p>
        </div>

        <div data-focus={draft.focus === "topics" || undefined} className="flex flex-col gap-2 px-6 py-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">Topics</p>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              <Counter value={topics.length} />
            </span>
          </div>
          <ol aria-label={topics.length === 0 ? "No topics yet" : undefined} className="flex flex-col">
            {topics.map((topic, index) => (
              <li
                key={topic.key}
                data-slot="preview-topic"
                data-fresh={topic.fresh ? "" : undefined}
                className="grid h-8 grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-2 text-sm"
              >
                <span className="font-mono text-xs text-muted-foreground tabular-nums">{pad(index + 1)}</span>
                <span className="truncate">{topic.name}</span>
                <span className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                  {draft.order === "sequence" && index > 0 && (
                    <IconLock
                      aria-label="Locked"
                      data-slot="preview-reveal"
                      style={changed.order ? wave(index - 1) : undefined}
                      className="size-3.5"
                    />
                  )}
                  {draft.order === "sequence" && draft.minutes && (
                    <span key={draft.minutes} data-slot="preview-reveal">
                      {draft.minutes} MIN
                    </span>
                  )}
                  {draft.order === "separately" && topic.opens && (
                    <span data-slot="preview-reveal" style={changed.order ? wave(index) : undefined}>
                      {stamp(topic.opens)}
                    </span>
                  )}
                </span>
              </li>
            ))}
            {placeholders.slice(topics.length).map((width) => (
              <li key={width} aria-hidden className="grid h-8 grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-2">
                <span className="h-2 w-4 rounded-sm bg-muted" />
                <span className={`h-2 rounded-sm bg-muted ${width}`} />
              </li>
            ))}
          </ol>
        </div>

        <div data-focus={draft.focus === "registration" || undefined} className="flex flex-col gap-2 px-6 py-5">
          <p className="text-xs text-muted-foreground">Registration</p>
          <dl className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
            <dt className="leading-6 text-muted-foreground">Number</dt>
            <dd key={draft.numbers.mode} data-slot="preview-reveal" className="flex min-h-6 items-center">
              {draft.numbers.mode === "assigned" ? (
                <span className="font-mono text-xs">
                  {[1, 2, 3].map((n) => formatReference(draft.numbers, n)).join(", ")} …
                </span>
              ) : (
                <span>
                  Their own
                  {draft.numbers.reference_prefix && (
                    <span className="font-mono text-xs text-muted-foreground">
                      {" "}
                      · {draft.numbers.reference_prefix}-…
                    </span>
                  )}
                </span>
              )}
            </dd>
            {(
              [
                ["Class", draft.classes],
                ["Division", draft.divisions],
              ] as const
            ).map(
              ([label, names]) =>
                names.length > 0 && (
                  <Fragment key={label}>
                    <dt className="leading-6 text-muted-foreground">{label}</dt>
                    <dd className="flex min-w-0 flex-wrap gap-1.5">
                      {names.map((name, index) =>
                        name ? (
                          <span
                            key={`${index}${name}`}
                            data-slot="preview-reveal"
                            className="inline-flex h-6 max-w-full items-center rounded-full border border-border px-2.5 text-xs"
                          >
                            <span className="truncate">{name}</span>
                          </span>
                        ) : (
                          <span
                            key={index}
                            aria-hidden
                            data-slot="preview-reveal"
                            className="h-6 w-16 rounded-full bg-muted"
                          />
                        ),
                      )}
                    </dd>
                  </Fragment>
                ),
            )}
          </dl>
        </div>

        <div data-focus={draft.focus === "submissions" || undefined} className="flex flex-col gap-1 px-6 py-5">
          <p className="text-xs text-muted-foreground">Submissions</p>
          <div key={windowMode(draft)} data-slot="preview-reveal" className="flex flex-col gap-1">
            {byHand ? (
              <p className="text-sm">Opened and closed by hand</p>
            ) : opens ? (
              <>
                <p className="font-mono text-xs">
                  {stamp(opens)}
                  {closes
                    ? ` – ${closes.slice(0, 10) === opens.slice(0, 10) ? closes.slice(11, 16) : stamp(closes)}`
                    : " · NO DEADLINE"}
                </p>
                <p className="font-mono text-xs text-muted-foreground uppercase">
                  {draft.timeZone.replaceAll("_", " ")}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Not set yet</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
