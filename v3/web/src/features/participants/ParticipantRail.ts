import type { ValidationStatus } from "@blikka/photos/validate";
import * as Match from "effect/Match";
import type * as Html from "effect/ui/html/Html";
import type { Participant, Submission } from "@/api/participants.ts";
import { IconAlertTriangle, IconCheck, IconDownload, IconMail } from "@/components/icons.ts";
import { StatusPill } from "@/components/StatusPill.ts";
import { UiButton, UiTextarea } from "@/components/ui/kit.ts";
import { toChildren, type UiChild, type UiChildren } from "@/components/ui/types.ts";
import { plural, position } from "@/lib/format.ts";
import { clock } from "@/lib/timeZone.ts";
import { participantStates, stateTones, topicStripe } from "./participantState.ts";

export type PhotoIssue = {
  readonly id: string;
  readonly position: number | null;
  readonly topic: string | null;
  readonly text: string;
  readonly submission: Submission | null;
  readonly overruled: boolean;
};

export type ParticipantRailOptions<M> = {
  readonly participant: Participant;
  readonly topics: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  readonly offset: number;
  readonly done: number;
  readonly missed: number;
  readonly until: Date | null;
  readonly now: Date;
  readonly live: boolean;
  readonly timeZone: string;
  readonly competitionClass: string | null;
  readonly division: string | null;
  // Every camera their photos came from, usually one.
  readonly cameras: ReadonlyArray<string>;
  readonly validationStatus: ValidationStatus;
  readonly issues: ReadonlyArray<PhotoIssue>;
  readonly canOverrule: boolean;
  readonly overruling: boolean;
  readonly verifiedNow: number | null;
  readonly note: string;
  readonly onVerify: M;
  readonly onNoteChange: (value: string) => M;
  readonly onOverrule: (findingId: string, overruled: boolean) => M;
  readonly onOpenPhoto: (position: number, name: string, submission: Submission) => M;
};

const duration = (from: Date, to: Date) => {
  const minutes = Math.max(0, Math.round((to.getTime() - from.getTime()) / 60_000));

  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

// shortcut: verification, the contact sheet and judging are made up from the
// participant's number and kept in memory, until the Api has them.
const deriveMadeUp = (participant: Participant, live: boolean, verifiedNow: number | null) => {
  const reference = participant.reference;
  const lastAt = participant.last_submitted_at ? new Date(participant.last_submitted_at) : null;
  const finished = participant.status === "finished";

  const seeded =
    finished && lastAt && reference % 3 !== 0 ? new Date(lastAt.getTime() + (8 + (reference % 20)) * 60_000) : null;

  const verifiedAt = seeded ?? (verifiedNow !== null ? new Date(verifiedNow) : null);

  return {
    verifiedAt,
    verifiedBy: verifiedNow !== null ? "You" : (["Ebba Lindqvist", "Omar Haddad", "Sara Nilsson"][reference % 3] ?? ""),
    round: !live && verifiedAt ? { name: "Round 1", votes: reference % 7, shortlisted: reference % 2 === 0 } : null,
  };
};

// The participant's way through the event, top to bottom, with the step that needs someone marked and its action at hand.
export const ParticipantRail = <M>(h: Html.H<M>, opts: ParticipantRailOptions<M>) => {
  const { participant, topics, offset, done, missed, until, now, live, timeZone } = opts;
  const madeUp = deriveMadeUp(participant, live, opts.verifiedNow);
  const registeredAt = participant.registered_at ? new Date(participant.registered_at) : null;
  const lastAt = participant.last_submitted_at ? new Date(participant.last_submitted_at) : null;
  const finished = participant.status === "finished";
  const openIndex = participant.topics.indexOf("open");
  const current = topics[openIndex];
  const onCourse = registeredAt ? duration(registeredAt, live || !lastAt ? now : lastAt) : null;

  const openIssues = opts.issues.filter((issue) => !issue.overruled);
  const overruledIssues = opts.issues.filter((issue) => issue.overruled);

  const checksTitle = Match.value(opts.validationStatus).pipe(
    Match.when("flagged", () => `${openIssues.length} to look at`),
    Match.when("unverified", () => "Missing EXIF"),
    Match.orElse(() => "Checks"),
  );

  const checksState: StageState =
    done === 0 || opts.validationStatus === "none"
      ? "later"
      : opts.validationStatus === "flagged" || opts.validationStatus === "unverified"
        ? "warn"
        : "done";

  return h.aside.class("flex flex-col gap-8 rounded-xl bg-muted/40 p-5 lg:sticky lg:top-6").children(
    h.section.class("flex flex-col gap-4").children(
      h.div.class("flex items-center justify-between gap-2").children(
        Label(h, "Progress"),
        StatusPill(h, {
          tone: stateTones[participant.status],
          children: participantStates.find((entry) => entry.value === participant.status)?.label ?? "",
        }),
      ),
      h.ol.class("flex flex-col").children(
        Stage(h, {
          title: "Registered",
          state: registeredAt ? "done" : "now",
          children: registeredAt
            ? h.span(`${clock(registeredAt, timeZone)} · ${participant.signed_in ? "Account" : "Guest"}`)
            : h.span("Added by the organizer, hasn't registered"),
        }),
        Stage(h, {
          title: `Photos ${done}/${topics.length}`,
          state: finished ? "done" : registeredAt ? "now" : "later",
          children: [
            registeredAt && participant.topics.length > 0
              ? h.div
                  .attr("aria-hidden", "true")
                  .class("h-1.5 rounded-full")
                  .style({ background: topicStripe(participant.topics) })
              : null,
            current
              ? h.span.children(
                  h.span.class("font-mono").children(position(offset + openIndex + 1)),
                  ` ${current.name} open${until && until > now ? ` · ${duration(now, until)} left` : ""}`,
                )
              : finished && lastAt
                ? h.span.children(
                    `Last at ${clock(lastAt, timeZone)} · ${onCourse ?? ""} on course`,
                    missed > 0 ? h.span.class("text-burn").children(` · ${missed} missed`) : null,
                  )
                : null,
          ],
        }),
        Stage(h, {
          title: checksTitle,
          state: checksState,
          children:
            done === 0
              ? h.span("Each photo is checked as it comes in")
              : opts.validationStatus === "none"
                ? h.span("No photo checks enabled for this event")
                : [
                    openIssues.length === 0
                      ? h.span(`All checks passed on ${plural(done, "photo")}`)
                      : h.ul.class("flex flex-col gap-1.5").children(
                          ...openIssues.map((issue) =>
                            h.li
                              .key(issue.id)
                              .class("flex items-start gap-2")
                              .children(
                                issue.submission !== null && issue.position !== null && issue.topic !== null
                                  ? h.button
                                      .attr("type", "button")
                                      .on("click", opts.onOpenPhoto(issue.position, issue.topic, issue.submission))
                                      .class("min-w-0 flex-1 cursor-pointer text-start text-foreground hover:underline")
                                      .children(
                                        h.span
                                          .class("font-mono text-muted-foreground")
                                          .children(position(issue.position)),
                                        ` ${issue.text}`,
                                      )
                                  : h.span.class("min-w-0 flex-1 text-foreground").children(issue.text),
                                opts.canOverrule
                                  ? UiButton(h, {
                                      class: "h-6 shrink-0 px-2 text-xs",
                                      disabled: opts.overruling,
                                      onClick: opts.onOverrule(issue.id, true),
                                      children: "Accept",
                                    })
                                  : null,
                              ),
                          ),
                        ),
                    overruledIssues.length > 0
                      ? h.ul.class("flex flex-col gap-1 border-t border-border/60 pt-2").children(
                          ...overruledIssues.map((issue) =>
                            h.li
                              .key(issue.id)
                              .class("flex items-center gap-2 text-xs text-muted-foreground")
                              .children(
                                h.span
                                  .class("min-w-0 flex-1 truncate line-through")
                                  .children(
                                    issue.position !== null ? `${position(issue.position)} ${issue.text}` : issue.text,
                                  ),
                                opts.canOverrule
                                  ? UiButton(h, {
                                      variant: "ghost",
                                      class: "h-5 shrink-0 px-1.5 text-xs",
                                      disabled: opts.overruling,
                                      onClick: opts.onOverrule(issue.id, false),
                                      children: "Undo",
                                    })
                                  : null,
                              ),
                          ),
                        )
                      : null,
                  ],
        }),
        Stage(h, {
          title: "Verified",
          state: madeUp.verifiedAt ? "done" : finished ? "now" : "later",
          children: madeUp.verifiedAt
            ? h.span(`${clock(madeUp.verifiedAt, timeZone)} by ${madeUp.verifiedBy}`)
            : finished
              ? [
                  h.span("Check their card and photo count at the desk"),
                  UiButton(h, {
                    variant: "solid",
                    class: "self-start",
                    onClick: opts.onVerify,
                    children: "Verify",
                  }),
                ]
              : h.span("At the desk, once they finish"),
        }),
        Stage(h, {
          title: "Contact sheet",
          state: madeUp.verifiedAt ? "done" : "later",
          children: madeUp.verifiedAt
            ? h.button
                .attr("type", "button")
                .class("flex w-fit cursor-pointer items-center gap-1 text-foreground")
                .children(IconDownload(h, { size: 14 }), " Download PDF")
            : h.span("Made when they're verified"),
        }),
        Stage(h, {
          title: "Judging",
          state: madeUp.round ? "done" : "later",
          last: true,
          children: madeUp.round
            ? h.span(
                `${madeUp.round.name} · ${plural(madeUp.round.votes, "vote")}${madeUp.round.shortlisted ? " · shortlisted" : ""}`,
              )
            : h.span("Not in a round yet"),
        }),
      ),
    ),
    h.section.class("flex flex-col gap-3").children(
      Label(h, "Details"),
      h.dl
        .class("grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px]")
        .children(
          ...row(h, "Email", participant.email),
          ...row(h, "Sign-in", participant.signed_in ? "Account" : "Guest link"),
          ...(opts.competitionClass ? row(h, "Class", opts.competitionClass) : []),
          ...(opts.division ? row(h, "Division", opts.division) : []),
          ...(opts.cameras.length > 0
            ? row(h, opts.cameras.length === 1 ? "Camera" : "Cameras", opts.cameras.join(", "))
            : []),
        ),
      UiButton(h, {
        class: "self-start",
        children: [IconMail(h, { size: 16 }), " Send their link again"],
      }),
    ),
    h.section.class("flex flex-col gap-3").children(
      Label(h, "Notes"),
      UiTextarea(h, {
        "aria-label": "Note for the team",
        rows: 3,
        value: opts.note,
        placeholder: "A note for the team, like “lost their card, gave a new one”",
        onInput: opts.onNoteChange,
      }),
    ),
  );
};

const Label = <M>(h: Html.H<M>, text: string) => h.h2.class("text-xs font-medium text-muted-foreground").children(text);

const row = <M>(h: Html.H<M>, term: string, value: UiChild<M>) => [
  h.dt.class("text-muted-foreground").children(term),
  h.dd.class("min-w-0 text-end wrap-anywhere").children(value),
];

type StageState = "done" | "now" | "warn" | "later";

const stageMarks = {
  done: "bg-leaf text-white",
  now: "bg-blue-hour text-white",
  warn: "bg-golden-hour text-white",
  later: "border-[1.5px] border-dashed border-muted-foreground/50",
} satisfies Record<StageState, string>;

const stageIcon = <M>(h: Html.H<M>, state: StageState) => {
  switch (state) {
    case "done":
      return IconCheck(h, { size: 12, stroke: 3 });
    case "warn":
      return IconAlertTriangle(h, { size: 11, stroke: 2.5 });
    case "now":
      return h.span.class("size-1.5 rounded-full bg-white");
    case "later":
      return null;
  }
};

const Stage = <M>(
  h: Html.H<M>,
  opts: {
    readonly title: string;
    readonly state: StageState;
    readonly last?: boolean | undefined;
    readonly children: UiChildren<M>;
  },
) => {
  const { title, state, last = false, children } = opts;

  return h.li
    .class("relative grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 pb-5 last:pb-0")
    .children(
      !last ? h.span.attr("aria-hidden", "true").class("absolute top-6 bottom-1 left-[0.6rem] w-px bg-border") : null,
      h.span
        .attr("aria-hidden", "true")
        .class(`mt-0.5 grid size-5 place-items-center rounded-full ${stageMarks[state]}`)
        .children(stageIcon(h, state)),
      h.div
        .class("flex min-w-0 flex-col gap-1")
        .children(
          h.span.class(`text-sm font-medium ${state === "later" ? "text-muted-foreground" : ""}`).children(title),
          h.div.class("flex flex-col gap-2 text-[13px] text-muted-foreground").children(...toChildren(children)),
        ),
    );
};
