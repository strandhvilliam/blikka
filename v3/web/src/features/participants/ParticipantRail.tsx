import { IconAlertTriangle, IconCheck, IconDownload, IconMail } from "@tabler/icons-react";
import { type ReactNode, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Textarea } from "@ui-sdk/react/textarea";
import type { Participant, Submission } from "@/api/participants.ts";
import { StatusPill } from "@/components/StatusPill.tsx";
import { plural, position } from "@/lib/format.ts";
import { participantStates, stateTones, topicStripe } from "./participantState.ts";
import { clock } from "@/lib/timeZone.ts";

export type PhotoIssue = { position: number; topic: string; text: string; submission: Submission };

type Props = {
  participant: Participant;
  topics: ReadonlyArray<{ id: string; name: string }>;
  offset: number;
  done: number;
  missed: number;
  until: Date | null;
  now: Date;
  live: boolean;
  timeZone: string;
  competitionClass: string | null;
  division: string | null;
  // Every camera their photos came from, usually one.
  cameras: ReadonlyArray<string>;
  // The flags still open; accepting one hands its position back to the page, which keeps the list.
  issues: ReadonlyArray<PhotoIssue>;
  onAccept: (position: number) => void;
  onOpenPhoto: (position: number, name: string, submission: Submission) => void;
};

const duration = (from: Date, to: Date) => {
  const minutes = Math.max(0, Math.round((to.getTime() - from.getTime()) / 60_000));

  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

// shortcut: verification, the contact sheet and judging are made up from the
// participant's number and kept in memory, until the Api has them.
function useMadeUp({ participant, live }: Props) {
  const reference = participant.reference;
  const lastAt = participant.last_submitted_at ? new Date(participant.last_submitted_at) : null;
  const finished = participant.status === "finished";

  const seeded =
    finished && lastAt && reference % 3 !== 0 ? new Date(lastAt.getTime() + (8 + (reference % 20)) * 60_000) : null;

  const [verifiedNow, setVerifiedNow] = useState<Date | null>(null);
  const verifiedAt = seeded ?? verifiedNow;

  return {
    verifiedAt,
    verifiedBy: verifiedNow ? "You" : ["Ebba Lindqvist", "Omar Haddad", "Sara Nilsson"][reference % 3],
    verify: () => setVerifiedNow(new Date()),
    round: !live && verifiedAt ? { name: "Round 1", votes: reference % 7, shortlisted: reference % 2 === 0 } : null,
  };
}

// The participant's way through the event, top to bottom, with the step that needs someone marked and its action at hand.
export function ParticipantRail(props: Props) {
  const { participant, topics, offset, done, missed, until, now, live, timeZone } = props;
  const madeUp = useMadeUp(props);
  const registeredAt = participant.registered_at ? new Date(participant.registered_at) : null;
  const lastAt = participant.last_submitted_at ? new Date(participant.last_submitted_at) : null;
  const finished = participant.status === "finished";
  const openIndex = participant.topics.indexOf("open");
  const current = topics[openIndex];
  const onCourse = registeredAt ? duration(registeredAt, live || !lastAt ? now : lastAt) : null;

  return (
    <aside className="flex flex-col gap-8 rounded-xl bg-muted/40 p-5 lg:sticky lg:top-6">
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <Label>Progress</Label>
          <StatusPill tone={stateTones[participant.status]}>
            {participantStates.find((entry) => entry.value === participant.status)?.label}
          </StatusPill>
        </div>
        <ol className="flex flex-col">
          <Stage title="Registered" state={registeredAt ? "done" : "now"}>
            {registeredAt ? (
              <span>
                {clock(registeredAt, timeZone)} · {participant.signed_in ? "Account" : "Guest"}
              </span>
            ) : (
              <span>Added by the organizer, hasn't registered</span>
            )}
          </Stage>
          <Stage title={`Photos ${done}/${topics.length}`} state={finished ? "done" : registeredAt ? "now" : "later"}>
            {registeredAt && participant.topics.length > 0 && (
              <div aria-hidden className="h-1.5 rounded-full" style={{ background: topicStripe(participant.topics) }} />
            )}
            {current ? (
              <span>
                <span className="font-mono">{position(offset + openIndex + 1)}</span> {current.name} open
                {until && until > now && ` · ${duration(now, until)} left`}
              </span>
            ) : finished && lastAt ? (
              <span>
                Last at {clock(lastAt, timeZone)} · {onCourse} on course
                {missed > 0 && <span className="text-burn"> · {missed} missed</span>}
              </span>
            ) : null}
          </Stage>
          <Stage
            title={props.issues.length > 0 ? `${props.issues.length} to look at` : "Checks"}
            state={done === 0 ? "later" : props.issues.length > 0 ? "warn" : "done"}
          >
            {done === 0 ? (
              <span>Each photo is checked as it comes in</span>
            ) : props.issues.length === 0 ? (
              <span>Nothing flagged in {done} photos</span>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {props.issues.map((issue) => (
                  <li key={issue.position} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => props.onOpenPhoto(issue.position, issue.topic, issue.submission)}
                      className="min-w-0 flex-1 cursor-pointer truncate text-start text-foreground hover:underline"
                    >
                      <span className="font-mono text-muted-foreground">{position(issue.position)}</span> {issue.text}
                    </button>
                    <Button className="h-6 px-2 text-xs" onClick={() => props.onAccept(issue.position)}>
                      Accept
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Stage>
          <Stage title="Verified" state={madeUp.verifiedAt ? "done" : finished ? "now" : "later"}>
            {madeUp.verifiedAt ? (
              <span>
                {clock(madeUp.verifiedAt, timeZone)} by {madeUp.verifiedBy}
              </span>
            ) : finished ? (
              <>
                <span>Check their card and photo count at the desk</span>
                <Button data-variant="solid" className="self-start" onClick={madeUp.verify}>
                  Verify
                </Button>
              </>
            ) : (
              <span>At the desk, once they finish</span>
            )}
          </Stage>
          <Stage title="Contact sheet" state={madeUp.verifiedAt ? "done" : "later"}>
            {madeUp.verifiedAt ? (
              <button type="button" className="flex w-fit cursor-pointer items-center gap-1 text-foreground">
                <IconDownload aria-hidden size={14} /> Download PDF
              </button>
            ) : (
              <span>Made when they're verified</span>
            )}
          </Stage>
          <Stage title="Judging" state={madeUp.round ? "done" : "later"} last>
            {madeUp.round ? (
              <span>
                {madeUp.round.name} · {plural(madeUp.round.votes, "vote")}
                {madeUp.round.shortlisted && " · shortlisted"}
              </span>
            ) : (
              <span>Not in a round yet</span>
            )}
          </Stage>
        </ol>
      </section>
      <section className="flex flex-col gap-3">
        <Label>Details</Label>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px]">
          <Row term="Email">{participant.email}</Row>
          <Row term="Sign-in">{participant.signed_in ? "Account" : "Guest link"}</Row>
          {props.competitionClass && <Row term="Class">{props.competitionClass}</Row>}
          {props.division && <Row term="Division">{props.division}</Row>}
          {props.cameras.length > 0 && (
            <Row term={props.cameras.length === 1 ? "Camera" : "Cameras"}>{props.cameras.join(", ")}</Row>
          )}
        </dl>
        <Button className="self-start">
          <IconMail aria-hidden size={16} /> Send their link again
        </Button>
      </section>
      <section className="flex flex-col gap-3">
        <Label>Notes</Label>
        <Textarea
          aria-label="Note for the team"
          rows={3}
          placeholder="A note for the team, like “lost their card, gave a new one”"
        />
      </section>
    </aside>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <h2 className="text-xs font-medium text-muted-foreground">{children}</h2>;
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="min-w-0 text-end wrap-anywhere">{children}</dd>
    </>
  );
}

type StageState = "done" | "now" | "warn" | "later";

const stageMarks = {
  done: "bg-leaf text-white",
  now: "bg-blue-hour text-white",
  warn: "bg-golden-hour text-white",
  later: "border-[1.5px] border-dashed border-muted-foreground/50",
} satisfies Record<StageState, string>;

function Stage({
  title,
  state,
  last = false,
  children,
}: {
  title: string;
  state: StageState;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="relative grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 pb-5 last:pb-0">
      {!last && <span aria-hidden className="absolute top-6 bottom-1 left-[0.6rem] w-px bg-border" />}
      <span aria-hidden className={`mt-0.5 grid size-5 place-items-center rounded-full ${stageMarks[state]}`}>
        {state === "done" && <IconCheck size={12} stroke={3} />}
        {state === "warn" && <IconAlertTriangle size={11} stroke={2.5} />}
        {state === "now" && <span className="size-1.5 rounded-full bg-white" />}
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <span className={`text-sm font-medium ${state === "later" ? "text-muted-foreground" : ""}`}>{title}</span>
        <div className="flex flex-col gap-2 text-[13px] text-muted-foreground">{children}</div>
      </div>
    </li>
  );
}
