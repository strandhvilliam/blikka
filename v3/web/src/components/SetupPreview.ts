import type * as Html from "effect/ui/html/Html";
import type { Class } from "@/api/classes.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import type { Topic } from "@/api/topics.ts";
import { position } from "@/lib/format.ts";
import { formatReference, type ReferenceFormat, type ReferenceMode } from "@/lib/reference.ts";
import { slugOf } from "@/lib/slug.ts";
import { stamp, wallClockOf, zoneName } from "@/lib/timeZone.ts";
import { type TopicOrder, topicOrder } from "@/lib/topicOrder.ts";
import { Counter } from "./Counter.ts";
import { IconLock } from "./icons.ts";
import { QrCode } from "./QrCode.ts";
import { Wordmark } from "./Wordmark.ts";

export type SetupDraft = {
  readonly name: string;
  readonly topics: ReadonlyArray<{
    readonly key: string;
    readonly name: string;
    readonly opens: string;
    readonly fresh?: boolean | undefined;
  }>;
  readonly order: TopicOrder;
  readonly minutes: number | null;
  readonly window: { readonly opens: string; readonly closes: string; readonly byHand: boolean };
  readonly timeZone: string;
  readonly classes: ReadonlyArray<string>;
  readonly divisions: ReadonlyArray<string>;
  readonly numbers: ReferenceFormat & { readonly mode: ReferenceMode };
  readonly focus?: "name" | "topics" | "registration" | "submissions" | undefined;
};

export const draftOf = (
  competition: Competition,
  topics: ReadonlyArray<Topic>,
  groups: { readonly classes: ReadonlyArray<Class>; readonly divisions: ReadonlyArray<Division> },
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

const placeholders = ["w-2/5", "w-1/3", "w-1/4"] as const;

const windowMode = (draft: SetupDraft) => (draft.window.byHand ? "by-hand" : draft.window.opens ? "dates" : "unset");

const wave = (index: number) => ({ "transition-delay": `${Math.min(200, Math.round(45 * Math.sqrt(index)))}ms` });

export const SetupPreview = <M>(h: Html.H<M>, draft: SetupDraft, showLabel = true, changed = false) => {
  const name = draft.name.trim();
  const slug = name ? slugOf(name) : "";
  const topics = draft.topics.filter((topic) => topic.name.trim());
  const { opens, closes, byHand } = draft.window;

  let card = h.div.attr("data-slot", "preview-card");

  if (changed) {
    card = card.attr("data-changed", "");
  }

  return h.div.class("flex w-full max-w-sm flex-col gap-3").children(
    showLabel
      ? h.p.class("font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase").children("Summary")
      : null,
    card.children(
      h.div.class("overflow-hidden rounded-t-[14px] bg-card").children(
        h.div
          .class(
            "flex items-center justify-between gap-3 bg-foreground px-5 py-3 text-background shadow-[inset_0_1px_0_rgb(255_255_255/0.14)]",
          )
          .children(
            Wordmark(h, "sm"),
            h.span
              .class("font-mono text-[10px] tracking-[0.14em] uppercase opacity-70 tabular-nums")
              .children(topics.length > 0 ? `${position(topics.length)} EXP` : "EVENT PASS"),
          ),
        h.div.class("divide-y divide-dashed divide-foreground/12").children(
          h.div
            .attrs(draft.focus === "name" ? { "data-focus": "" } : {})
            .class("flex min-w-0 flex-col gap-1 px-5 py-5")
            .children(
              h.p
                .class(
                  `text-[1.375rem] leading-tight font-semibold tracking-[-0.025em] wrap-anywhere ${name ? "" : "text-muted-foreground"}`,
                )
                .children(name || "Your event"),
              h.p.class("h-4 truncate font-mono text-xs text-muted-foreground").children(slug ? `/e/${slug}` : "/e/…"),
            ),
          h.div
            .attrs(draft.focus === "topics" ? { "data-focus": "" } : {})
            .class("flex flex-col gap-2.5 px-5 py-4")
            .children(
              h.div
                .class(
                  "flex items-center justify-between gap-3 font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase",
                )
                .children(h.p("Topics"), h.span.class("tabular-nums").children(Counter(h, topics.length))),
              h.ol
                .attrs(topics.length === 0 ? { "aria-label": "No topics yet" } : {})
                .class("flex flex-col")
                .children(
                  ...topics.map((topic, index) =>
                    h.li
                      .key(topic.key)
                      .attr("data-slot", "preview-topic")
                      .attrs(topic.fresh ? { "data-fresh": "" } : {})
                      .class("grid h-8 grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-2 text-sm")
                      .children(
                        h.span
                          .class("font-mono text-[11px] text-muted-foreground/80 tabular-nums")
                          .children(position(index + 1)),
                        h.span.class("truncate font-medium").children(topic.name),
                        h.span.class("flex items-center gap-1.5 font-mono text-xs text-muted-foreground").children(
                          draft.order === "sequence" && index > 0
                            ? h.span
                                .attr("data-slot", "preview-reveal")
                                .style(changed ? wave(index - 1) : {})
                                .children(IconLock(h, { "aria-label": "Locked", class: "size-3.5" }))
                            : null,
                          draft.order === "sequence" && draft.minutes
                            ? h.span
                                .key(String(draft.minutes))
                                .attr("data-slot", "preview-reveal")
                                .children(`${draft.minutes} MIN`)
                            : null,
                          draft.order === "separately" && topic.opens
                            ? h.span
                                .attr("data-slot", "preview-reveal")
                                .style(changed ? wave(index) : {})
                                .children(stamp(topic.opens))
                            : null,
                        ),
                      ),
                  ),
                  ...placeholders.slice(topics.length).map((width, index) =>
                    h.li
                      .key(width)
                      .attr("aria-hidden", "true")
                      .class("grid h-8 grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-2")
                      .children(
                        h.span
                          .class("font-mono text-[11px] text-muted-foreground/30 tabular-nums")
                          .children(position(topics.length + index + 1)),
                        h.span.class(`h-1.5 rounded-full bg-foreground/[0.06] ${width}`),
                      ),
                  ),
                ),
            ),
        ),
      ),
      h.div
        .attr("aria-hidden", "true")
        .attr("data-slot", "ticket-tear")
        .children(h.span.class("w-full border-t border-dashed border-foreground/15")),
      h.div.class("divide-y divide-dashed divide-foreground/12 overflow-hidden rounded-b-[14px] bg-card").children(
        h.div
          .attrs(draft.focus === "registration" ? { "data-focus": "" } : {})
          .class("flex flex-col gap-2 px-5 py-4")
          .children(
            h.p
              .class("font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase")
              .children("Registration"),
            h.dl.class("grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm").children(
              h.dt.class("leading-6 text-muted-foreground").children("Number"),
              h.dd
                .key(draft.numbers.mode)
                .attr("data-slot", "preview-reveal")
                .class("flex min-h-6 items-center")
                .children(
                  draft.numbers.mode === "assigned"
                    ? h.span
                        .class("font-mono text-xs")
                        .children(`${[1, 2, 3].map((n) => formatReference(draft.numbers, n)).join(", ")} …`)
                    : h.span(
                        "Their own",
                        draft.numbers.reference_prefix
                          ? h.span
                              .class("font-mono text-xs text-muted-foreground")
                              .children(` · ${draft.numbers.reference_prefix}-…`)
                          : null,
                      ),
                ),
              ...(
                [
                  ["Class", draft.classes],
                  ["Division", draft.divisions],
                ] as const
              ).flatMap(([label, names]) =>
                names.length > 0
                  ? [
                      h.dt.key(`${label}-dt`).class("leading-6 text-muted-foreground").children(label),
                      h.dd
                        .key(`${label}-dd`)
                        .class("flex min-w-0 flex-wrap gap-1.5")
                        .children(
                          ...names.map((chipName, index) =>
                            chipName
                              ? h.span
                                  .key(`slot-${index}`)
                                  .attr("data-slot", "preview-reveal")
                                  .class(
                                    "inline-flex h-6 max-w-full items-center rounded-full border border-border px-2.5 text-xs",
                                  )
                                  .children(h.span.class("truncate").children(chipName))
                              : h.span
                                  .key(`slot-${index}`)
                                  .attr("aria-hidden", "true")
                                  .attr("data-slot", "preview-reveal")
                                  .class("h-6 w-16 rounded-full bg-muted"),
                          ),
                        ),
                    ]
                  : [],
              ),
            ),
          ),
        h.div
          .attrs(draft.focus === "submissions" ? { "data-focus": "" } : {})
          .class("flex flex-col gap-1.5 px-5 py-4")
          .children(
            h.p
              .class("font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase")
              .children("Submissions"),
            h.div
              .key(windowMode(draft))
              .attr("data-slot", "preview-reveal")
              .class("flex flex-col gap-1")
              .children(
                byHand
                  ? h.p.class("text-sm").children("Opened and closed by hand")
                  : opens
                    ? h.div
                        .style({ display: "contents" })
                        .children(
                          h.p
                            .class("font-mono text-xs")
                            .children(
                              `${stamp(opens)}${
                                closes
                                  ? ` – ${closes.slice(0, 10) === opens.slice(0, 10) ? closes.slice(11, 16) : stamp(closes)}`
                                  : " · NO DEADLINE"
                              }`,
                            ),
                          h.p
                            .class("font-mono text-xs text-muted-foreground uppercase")
                            .children(zoneName(draft.timeZone)),
                        )
                    : h.p.class("text-sm text-muted-foreground").children("Not set yet"),
              ),
          ),
        h.div.class("flex items-center gap-4 bg-foreground/[0.025] px-5 py-4").children(
          h.div
            .attr("aria-hidden", "true")
            .class(
              "relative grid size-14 shrink-0 place-items-center rounded-lg border border-foreground/10 bg-card p-1.5 shadow-[0_1px_2px_rgb(0_0_0/0.05)]",
            )
            .children(
              h.span.class(
                "pointer-events-none absolute top-0.5 left-0.5 size-1.5 rounded-tl-[2px] border-t border-l border-foreground/35",
              ),
              h.span.class(
                "pointer-events-none absolute top-0.5 right-0.5 size-1.5 rounded-tr-[2px] border-t border-r border-foreground/35",
              ),
              h.span.class(
                "pointer-events-none absolute bottom-0.5 left-0.5 size-1.5 rounded-bl-[2px] border-b border-l border-foreground/35",
              ),
              h.span.class(
                "pointer-events-none absolute right-0.5 bottom-0.5 size-1.5 rounded-br-[2px] border-r border-b border-foreground/35",
              ),
              QrCode(h, {
                value: slug ? `/e/${slug}` : "blikka",
                size: 40,
                bgColor: "transparent",
                fgColor: "currentColor",
              }),
            ),
          h.div
            .class("flex min-w-0 flex-col gap-0.5")
            .children(
              h.p.class("text-xs font-medium").children("Participant pass"),
              h.p.class("text-xs text-muted-foreground").children("Scan on event day to join and upload."),
            ),
        ),
      ),
    ),
  );
};
