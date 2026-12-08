import type { ReactNode } from "react";
import { Card } from "@/components/Card.tsx";
import type { SetupDraft } from "@/components/SetupPreview.tsx";
import { position } from "@/lib/format.ts";
import { formatReference } from "@/lib/reference.ts";
import { slugOf } from "@/lib/slug.ts";
import { stamp, zoneName } from "@/lib/timeZone.ts";
import { SetupFrame } from "../SetupFrame.tsx";
import type { StepProps } from "./stepProps.ts";

export function SummaryAnswer({ draft, frame, next }: StepProps) {
  const name = draft.name.trim();
  const slug = name ? slugOf(name) : "";

  return (
    <SetupFrame
      {...frame}
      question="Review your event"
      hint="Check the details to make sure everything looks right. You can still change anything later in Configuration."
      completion={{ title: "Event created", subtitle: slug ? `/e/${slug}` : undefined }}
      complete
      submit={() => next()}
    >
      {() => <EventSummaryCard draft={draft} />}
    </SetupFrame>
  );
}

function EventSummaryCard({ draft }: { draft: SetupDraft }) {
  const name = draft.name.trim();
  const slug = name ? slugOf(name) : "";
  const topics = draft.topics.filter((topic) => topic.name.trim());
  const { opens, closes } = draft.window;

  return (
    <Card>
      <dl className="divide-y divide-border">
        <Row label="Event">
          <span className="font-medium wrap-anywhere">{name || "Your event"}</span>
          {slug && <span className="font-mono text-xs text-muted-foreground wrap-anywhere">/e/{slug}</span>}
        </Row>

        <Row label="Topics">
          {topics.length === 0 ? (
            <span className="text-muted-foreground">None</span>
          ) : topics.length === 1 && topics[0] ? (
            <span className="font-medium wrap-anywhere">{topics[0].name}</span>
          ) : (
            <ol className="flex flex-col gap-1">
              {topics.map((topic, index) => (
                <li key={topic.key} className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-baseline gap-2">
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">{position(index + 1)}</span>
                  <span className="truncate font-medium">{topic.name}</span>
                  {draft.order === "sequence" && draft.minutes && (
                    <span className="font-mono text-xs text-muted-foreground">{draft.minutes} min</span>
                  )}
                  {draft.order === "separately" && topic.opens && (
                    <span className="font-mono text-xs text-muted-foreground">{stamp(topic.opens)}</span>
                  )}
                </li>
              ))}
            </ol>
          )}
        </Row>

        {draft.classes.length > 0 && (
          <Row label="Classes">
            <span className="wrap-anywhere">{draft.classes.join(", ")}</span>
          </Row>
        )}

        {draft.divisions.length > 0 && (
          <Row label="Divisions">
            <span className="wrap-anywhere">{draft.divisions.join(", ")}</span>
          </Row>
        )}

        <Row label="Numbers">
          {draft.numbers.mode === "assigned" ? (
            <>
              <span>Assigned automatically</span>
              <span className="font-mono text-xs text-muted-foreground">
                {[1, 2, 3].map((n) => formatReference(draft.numbers, n)).join(", ")} …
              </span>
            </>
          ) : (
            <span>
              Participants enter their own
              {draft.numbers.reference_prefix && (
                <span className="font-mono text-xs text-muted-foreground"> · {draft.numbers.reference_prefix}-…</span>
              )}
            </span>
          )}
        </Row>

        <Row label="Submissions">
          {opens ? (
            <>
              <span className="font-mono text-xs">
                {stamp(opens)}
                {closes
                  ? ` – ${closes.slice(0, 10) === opens.slice(0, 10) ? closes.slice(11, 16) : stamp(closes)}`
                  : " · No deadline"}
              </span>
              <span className="font-mono text-xs text-muted-foreground">{zoneName(draft.timeZone)}</span>
            </>
          ) : (
            <span>Opened and closed by hand</span>
          )}
        </Row>
      </dl>
    </Card>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-4 gap-y-1 px-5 py-3.5 sm:grid-cols-[7.5rem_minmax(0,1fr)]">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-col gap-0.5 text-sm">{children}</dd>
    </div>
  );
}
