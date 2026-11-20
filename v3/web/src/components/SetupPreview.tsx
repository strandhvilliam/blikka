import { IconLock } from "@tabler/icons-react";
import type { Competition } from "@/api/competitions.ts";
import type { Topic } from "@/api/topics.ts";
import { type TopicOrder, topicOrder } from "@/components/TopicOrder.tsx";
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
};

export const draftOf = (
  competition: Competition,
  topics: ReadonlyArray<Topic>,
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
  };
};

const pad = (n: number) => String(n).padStart(2, "0");

export function SetupPreview({ draft }: { draft: SetupDraft }) {
  const name = draft.name.trim();
  const topics = draft.topics.filter((topic) => topic.name.trim());
  const { opens, closes, byHand } = draft.window;

  return (
    <div className="flex w-full max-w-sm flex-col gap-3">
      <p className="text-sm text-muted-foreground">What participants get</p>
      <div className="flex flex-col gap-6 rounded-[12px] border border-border bg-card p-6">
        <div className="flex min-w-0 flex-col gap-1">
          <p
            className={`text-xl font-semibold tracking-[-0.02em] wrap-anywhere ${name ? "" : "text-muted-foreground"}`}
          >
            {name || "Your event"}
          </p>
          {name && <p className="truncate font-mono text-xs text-muted-foreground">/e/{slugOf(name)}</p>}
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono text-xs tabular-nums">
              00<span className="text-muted-foreground">/{pad(topics.length)}</span>
            </span>
            <span aria-hidden data-slot="setup-ticks">
              {topics.map((topic, index) => (
                <span key={topic.key} data-state={index === 0 ? "current" : "next"} />
              ))}
            </span>
          </div>
          {topics.length === 0 ? (
            <ul aria-label="No topics yet" className="flex flex-col border-y border-border">
              {["w-2/5", "w-1/3", "w-1/4"].map((width) => (
                <li key={width} className="flex items-center gap-3 border-border py-3 not-first:border-t">
                  <span className="h-2 w-4 rounded-sm bg-muted" />
                  <span className={`h-2 rounded-sm bg-muted ${width}`} />
                </li>
              ))}
            </ul>
          ) : (
            <ol className="flex flex-col border-y border-border">
              {topics.map((topic, index) => (
                <li
                  key={topic.key}
                  data-slot="preview-topic"
                  data-fresh={topic.fresh ? "" : undefined}
                  className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-2 border-border py-2.5 not-first:border-t"
                >
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">{pad(index + 1)}</span>
                  <span className="truncate">{topic.name}</span>
                  <span className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                    {draft.order === "sequence" && index > 0 && <IconLock aria-label="Locked" className="size-3.5" />}
                    {draft.order === "sequence" && draft.minutes && `${draft.minutes} MIN`}
                    {draft.order === "separately" && topic.opens && stamp(topic.opens)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <p className="text-xs text-muted-foreground">Submissions</p>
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
              <p className="font-mono text-xs text-muted-foreground uppercase">{draft.timeZone.replaceAll("_", " ")}</p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Not set yet</p>
          )}
        </div>
      </div>
    </div>
  );
}
