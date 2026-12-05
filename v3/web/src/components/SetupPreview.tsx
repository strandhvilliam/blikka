import { IconLock } from "@tabler/icons-react";
import { QRCodeSVG } from "qrcode.react";
import { Fragment, useState } from "react";
import type { Class } from "@/api/classes.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import type { Topic } from "@/api/topics.ts";
import { Counter } from "@/components/Counter.tsx";
import { Wordmark } from "@/components/Wordmark.tsx";
import { position } from "@/lib/format.ts";
import { type ReferenceFormat, type ReferenceMode, formatReference } from "@/lib/reference.ts";
import { slugOf } from "@/lib/slug.ts";
import { stamp, wallClockOf, zoneName } from "@/lib/timeZone.ts";
import { type TopicOrder, topicOrder } from "@/lib/topicOrder.ts";

export type SetupDraft = {
  name: string;
  topics: Array<{ key: string; name: string; opens: string; fresh?: boolean }>;
  order: TopicOrder;
  minutes: number | null;
  window: { opens: string; closes: string; byHand: boolean };
  timeZone: string;
  classes: Array<string>;
  divisions: Array<string>;
  numbers: ReferenceFormat & { mode: ReferenceMode };
  focus?: "name" | "topics" | "registration" | "submissions";
};

export const draftOf = (
  competition: Competition,
  topics: ReadonlyArray<Topic>,
  groups: { classes: ReadonlyArray<Class>; divisions: ReadonlyArray<Division> },
  order: TopicOrder = topicOrder(competition, topics),
): SetupDraft => ({
  name: competition.name,
  topics: topics.map((topic) => ({
    key: topic.id,
    name: topic.name,
    opens: wallClockOf(topic.opens_at, competition.time_zone),
  })),
  order,
  minutes: competition.minutes_per_topic,
  window: {
    opens: wallClockOf(competition.opens_at, competition.time_zone),
    closes: wallClockOf(competition.closes_at, competition.time_zone),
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
});

const placeholders = ["w-2/5", "w-1/3", "w-1/4"];

const windowMode = (draft: SetupDraft) => (draft.window.byHand ? "by-hand" : draft.window.opens ? "dates" : "unset");

const choices = (draft: SetupDraft) =>
  [draft.minutes, windowMode(draft), draft.classes.length, draft.divisions.length, draft.numbers.mode].join("|");

const wave = (index: number) => ({ transitionDelay: `${Math.min(200, Math.round(45 * Math.sqrt(index)))}ms` });

export function SetupPreview({ draft, showLabel = true }: { draft: SetupDraft; showLabel?: boolean }) {
  const name = draft.name.trim();
  const slug = name ? slugOf(name) : "";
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
      {showLabel && <p className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">Summary</p>}
      <div data-slot="preview-card" data-changed={any || undefined}>
        <div className="overflow-hidden rounded-t-[14px] bg-card">
          <div className="flex items-center justify-between gap-3 bg-foreground px-5 py-3 text-background shadow-[inset_0_1px_0_rgb(255_255_255/0.14)]">
            <Wordmark size="sm" />
            <span className="font-mono text-[10px] tracking-[0.14em] uppercase opacity-70 tabular-nums">
              {topics.length > 0 ? `${position(topics.length)} EXP` : "EVENT PASS"}
            </span>
          </div>

          <div className="divide-y divide-dashed divide-foreground/12">
            <div data-focus={draft.focus === "name" || undefined} className="flex min-w-0 flex-col gap-1 px-5 py-5">
              <p
                className={`text-[1.375rem] leading-tight font-semibold tracking-[-0.025em] wrap-anywhere ${name ? "" : "text-muted-foreground"}`}
              >
                {name || "Your event"}
              </p>
              <p className="h-4 truncate font-mono text-xs text-muted-foreground">{slug ? `/e/${slug}` : "/e/…"}</p>
            </div>

            <div data-focus={draft.focus === "topics" || undefined} className="flex flex-col gap-2.5 px-5 py-4">
              <div className="flex items-center justify-between gap-3 font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
                <p>Topics</p>
                <span className="tabular-nums">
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
                    <span className="font-mono text-[11px] text-muted-foreground/80 tabular-nums">
                      {position(index + 1)}
                    </span>
                    <span className="truncate font-medium">{topic.name}</span>
                    <span className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                      {draft.order === "sequence" && index > 0 && (
                        <IconLock
                          aria-label="Locked"
                          data-slot="preview-reveal"
                          style={order ? wave(index - 1) : undefined}
                          className="size-3.5"
                        />
                      )}
                      {draft.order === "sequence" && draft.minutes && (
                        <span key={draft.minutes} data-slot="preview-reveal">
                          {draft.minutes} MIN
                        </span>
                      )}
                      {draft.order === "separately" && topic.opens && (
                        <span data-slot="preview-reveal" style={order ? wave(index) : undefined}>
                          {stamp(topic.opens)}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
                {placeholders.slice(topics.length).map((width, index) => (
                  <li key={width} aria-hidden className="grid h-8 grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-2">
                    <span className="font-mono text-[11px] text-muted-foreground/30 tabular-nums">
                      {position(topics.length + index + 1)}
                    </span>
                    <span className={`h-1.5 rounded-full bg-foreground/[0.06] ${width}`} />
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>

        <div aria-hidden data-slot="ticket-tear">
          <span className="w-full border-t border-dashed border-foreground/15" />
        </div>

        <div className="divide-y divide-dashed divide-foreground/12 overflow-hidden rounded-b-[14px] bg-card">
          <div data-focus={draft.focus === "registration" || undefined} className="flex flex-col gap-2 px-5 py-4">
            <p className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">Registration</p>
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
                        {names.map((chipName, index) =>
                          chipName ? (
                            <span
                              key={`slot-${index}`}
                              data-slot="preview-reveal"
                              className="inline-flex h-6 max-w-full items-center rounded-full border border-border px-2.5 text-xs"
                            >
                              <span className="truncate">{chipName}</span>
                            </span>
                          ) : (
                            <span
                              key={`slot-${index}`}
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

          <div data-focus={draft.focus === "submissions" || undefined} className="flex flex-col gap-1.5 px-5 py-4">
            <p className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">Submissions</p>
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
                  <p className="font-mono text-xs text-muted-foreground uppercase">{zoneName(draft.timeZone)}</p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Not set yet</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4 bg-foreground/[0.025] px-5 py-4">
            <div
              aria-hidden
              className="relative grid size-14 shrink-0 place-items-center rounded-lg border border-foreground/10 bg-card p-1.5 shadow-[0_1px_2px_rgb(0_0_0/0.05)]"
            >
              <span className="pointer-events-none absolute top-0.5 left-0.5 size-1.5 rounded-tl-[2px] border-t border-l border-foreground/35" />
              <span className="pointer-events-none absolute top-0.5 right-0.5 size-1.5 rounded-tr-[2px] border-t border-r border-foreground/35" />
              <span className="pointer-events-none absolute bottom-0.5 left-0.5 size-1.5 rounded-bl-[2px] border-b border-l border-foreground/35" />
              <span className="pointer-events-none absolute right-0.5 bottom-0.5 size-1.5 rounded-br-[2px] border-r border-b border-foreground/35" />
              <QRCodeSVG
                value={slug ? `/e/${slug}` : "blikka"}
                size={42}
                marginSize={0}
                bgColor="transparent"
                fgColor="currentColor"
                className={`size-[42px] transition-opacity duration-200 ${slug ? "text-foreground/90" : "text-foreground/30"}`}
              />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="font-mono text-[9px] tracking-[0.16em] text-muted-foreground uppercase">
                {slug ? "Scan to enter" : "Event link"}
              </span>
              <span className="truncate font-mono text-xs font-medium">{slug ? `/e/${slug}` : "DRAFT"}</span>
              <span className="truncate font-mono text-[10px] text-muted-foreground/80 uppercase">
                {zoneName(draft.timeZone)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
