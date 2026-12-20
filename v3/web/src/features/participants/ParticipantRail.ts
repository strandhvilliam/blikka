import type { ValidationStatus } from "@blikka/photos/validate";
import type * as Html from "effect/ui/html/Html";
import type { Participant, Submission } from "@/api/participants.ts";
import { IconAlertTriangle, IconCheck, IconCopy } from "@/components/icons.ts";
import { StatusPill } from "@/components/StatusPill.ts";
import { UiButton, UiTextarea } from "@/components/ui/kit.ts";
import { toChildren, type UiChild, type UiChildren } from "@/components/ui/types.ts";
import { plural, position } from "@/lib/format.ts";
import { clock } from "@/lib/timeZone.ts";
import { formatDuration, type VerificationSummary } from "./ParticipantPage.logic.ts";
import { participantStates, stateTones } from "./participantState.ts";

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
  readonly reference: string;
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
  readonly verification: VerificationSummary;
  readonly note: string;
  readonly noteSaved: boolean;
  readonly onVerify: M;
  readonly onCopyEmail: M;
  readonly onResendLink: M;
  readonly onNoteChange: (value: string) => M;
  readonly onOverrule: (findingId: string, overruled: boolean) => M;
  readonly onOpenPhoto: (position: number, name: string, submission: Submission) => M;
};

type ActivityDotTone = "done" | "leaf" | "now" | "warn" | "later";

const dotStyles: Readonly<Record<ActivityDotTone, string>> = {
  done: "bg-muted-foreground/55",
  leaf: "bg-leaf",
  now: "bg-blue-hour ring-3 ring-blue-hour/18",
  warn: "bg-golden-hour ring-3 ring-golden-hour/20",
  later: "border-[1.5px] border-muted-foreground/45 bg-card",
};

type ActivityEntry<M> = {
  readonly key: string;
  readonly dot: ActivityDotTone;
  readonly title: string;
  readonly time?: string | undefined;
  readonly muted?: boolean | undefined;
  readonly detail?: UiChildren<M> | undefined;
};

const SectionHeading = <M>(h: Html.H<M>, title: string, right?: UiChild<M>) =>
  h.div
    .class("flex items-center justify-between gap-2")
    .children(
      h.h2.class("text-[11px] font-medium tracking-[0.03em] text-muted-foreground uppercase").children(title),
      right ?? null,
    );

const DetailRow = <M>(h: Html.H<M>, term: string, value: UiChild<M>) => [
  h.dt.class("text-muted-foreground").children(term),
  h.dd.class("flex min-w-0 items-center justify-end gap-1.5 text-end text-foreground").children(value),
];

const ActivityRow = <M>(h: Html.H<M>, entry: ActivityEntry<M>, last: boolean) =>
  h.li
    .key(entry.key)
    .class("relative grid grid-cols-[1rem_minmax(0,1fr)] gap-x-2.5 pb-3.5 last:pb-0")
    .children(
      !last
        ? h.span.attr("aria-hidden", "true").class("absolute top-[15px] bottom-0.5 left-[7.5px] w-px bg-border")
        : null,
      h.span
        .attr("aria-hidden", "true")
        .class(`relative z-10 mx-auto mt-[5px] size-2 rounded-full ${dotStyles[entry.dot]}`),
      h.div
        .class("flex min-w-0 flex-col gap-0.5")
        .children(
          h.div
            .class("flex items-baseline justify-between gap-2")
            .children(
              h.span
                .class(`text-[13px] font-medium ${entry.muted ? "text-muted-foreground" : "text-foreground"}`)
                .children(entry.title),
              entry.time
                ? h.span.class("shrink-0 font-mono text-[11px] text-muted-foreground").children(entry.time)
                : null,
            ),
          entry.detail !== undefined
            ? h.div.class("flex flex-col gap-1.5 text-xs text-muted-foreground").children(...toChildren(entry.detail))
            : null,
        ),
    );

// Docked hairline inspector rail: contextual attention card, compact details, quiet chronological activity, team note.
export const ParticipantRail = <M>(h: Html.H<M>, opts: ParticipantRailOptions<M>) => {
  const { participant, topics, offset, done, missed, until, now, live, timeZone, verification } = opts;
  const registeredAt = participant.registered_at ? new Date(participant.registered_at) : null;
  const lastAt = participant.last_submitted_at ? new Date(participant.last_submitted_at) : null;
  const finished = participant.status === "finished";
  const openIndex = participant.topics.indexOf("open");
  const current = topics[openIndex];
  const onCourse = registeredAt ? formatDuration(registeredAt, live || !lastAt ? now : lastAt) : null;

  const openIssues = opts.issues.filter((issue) => !issue.overruled);
  const overruledIssues = opts.issues.filter((issue) => issue.overruled);
  const statusLabel = participantStates.find((entry) => entry.value === participant.status)?.label ?? "";

  const activities: Array<ActivityEntry<M>> = [];

  if (verification.round) {
    activities.push({
      key: "judging",
      dot: "done",
      title: "Judging",
      time: verification.round.name,
      detail: h.span(
        `${plural(verification.round.votes, "vote")}${verification.round.shortlisted ? " · shortlisted" : ""}`,
      ),
    });
  }

  if (verification.verifiedAt) {
    activities.push({
      key: "verified",
      dot: "leaf",
      title: "Verified",
      time: clock(verification.verifiedAt, timeZone),
      detail: h.span(`Checked by ${verification.verifiedBy}`),
    });
  } else if (finished) {
    activities.push({
      key: "verify-pending",
      dot: "now",
      title: "Ready for verification",
      time: "Desk",
      detail: h.span("Confirm card and photo count"),
    });
  }

  // Only show photo checks in Activity when checks are actually enabled for this event.
  if (opts.validationStatus !== "none" && done > 0) {
    if (openIssues.length > 0) {
      activities.push({
        key: "checks-flagged",
        dot: "warn",
        title: `${plural(openIssues.length, "check")} flagged`,
        detail: h.span("Needs review above before verifying"),
      });
    } else if (opts.validationStatus === "unverified") {
      activities.push({
        key: "checks-unverified",
        dot: "warn",
        title: "Missing EXIF",
        detail: h.span("Photos arrived without EXIF metadata"),
      });
    } else {
      activities.push({
        key: "checks-passed",
        dot: "done",
        title: "Photo checks passed",
        time: `${done}/${done}`,
        detail:
          overruledIssues.length === 0
            ? h.span(`All checks passed on ${plural(done, "photo")}`)
            : h.ul.class("flex flex-col gap-1 pt-0.5").children(
                ...overruledIssues.map((issue) =>
                  h.li
                    .key(issue.id)
                    .class("flex items-center gap-2 text-xs text-muted-foreground")
                    .children(
                      h.span
                        .class("min-w-0 flex-1 truncate line-through")
                        .children(issue.position !== null ? `${position(issue.position)} ${issue.text}` : issue.text),
                      opts.canOverrule
                        ? h.button
                            .attr("type", "button")
                            .disabled(opts.overruling)
                            .on("click", opts.onOverrule(issue.id, false))
                            .class(
                              "shrink-0 cursor-pointer rounded px-1.5 py-0.5 text-xs font-medium text-blue-hour-ink transition-colors hover:bg-blue-hour/10 hover:text-foreground disabled:opacity-50",
                            )
                            .children("Undo")
                        : null,
                    ),
                ),
              ),
      });
    }
  }

  activities.push({
    key: "photos",
    dot: finished ? "done" : registeredAt ? "now" : "later",
    title: `Photos ${done}/${topics.length}`,
    time: lastAt ? clock(lastAt, timeZone) : undefined,
    muted: !registeredAt,
    detail: current
      ? h.span.children(
          h.span.class("font-mono").children(position(offset + openIndex + 1)),
          ` ${current.name} open${until && until > now ? ` · ${formatDuration(now, until)} left` : ""}`,
        )
      : finished && lastAt
        ? h.span.children(
            `${onCourse ?? ""} on course`,
            missed > 0 ? h.span.class("text-burn").children(` · ${missed} missed`) : null,
          )
        : !registeredAt
          ? h.span("Waiting to register")
          : undefined,
  });

  activities.push({
    key: "registered",
    dot: registeredAt ? "done" : "now",
    title: "Registered",
    time: registeredAt ? clock(registeredAt, timeZone) : undefined,
    detail: registeredAt
      ? h.span(participant.signed_in ? "Account sign-in" : "Guest link")
      : h.span("Added by the organizer, hasn't registered"),
  });

  const attentionCard =
    openIssues.length > 0
      ? h.div
          .class("mx-4 mt-4 flex flex-col gap-2.5 rounded-xl border border-golden-hour/28 bg-golden-hour/8 p-3.5")
          .children(
            h.div
              .class("flex items-center gap-1.5 text-[13px] font-medium text-golden-hour-ink")
              .children(
                IconAlertTriangle(h, { size: 14, stroke: 2.3, class: "shrink-0" }),
                openIssues.length === 1
                  ? "1 photo check needs review"
                  : `${openIssues.length} photo checks need review`,
              ),
            h.ul.class("flex flex-col gap-2").children(
              ...openIssues.map((issue) =>
                h.li
                  .key(issue.id)
                  .class("flex items-start justify-between gap-2 text-xs")
                  .children(
                    issue.submission !== null && issue.position !== null && issue.topic !== null
                      ? h.button
                          .attr("type", "button")
                          .on("click", opts.onOpenPhoto(issue.position, issue.topic, issue.submission))
                          .class("min-w-0 flex-1 cursor-pointer text-start text-foreground hover:underline")
                          .children(
                            h.span.class("font-mono text-muted-foreground").children(position(issue.position)),
                            ` ${issue.text}`,
                          )
                      : h.span.class("min-w-0 flex-1 text-foreground").children(issue.text),
                    opts.canOverrule
                      ? UiButton(h, {
                          variant: "raised",
                          class: "h-6 shrink-0 px-2.5 text-[11.5px]",
                          disabled: opts.overruling,
                          onClick: opts.onOverrule(issue.id, true),
                          children: "Accept",
                        })
                      : null,
                  ),
              ),
            ),
          )
      : !verification.verifiedAt && finished
        ? h.div
            .class("mx-4 mt-4 flex flex-col gap-2.5 rounded-xl border border-border bg-card p-3.5 shadow-xs")
            .children(
              h.div
                .class("flex flex-col gap-0.5")
                .children(
                  h.span.class("text-[13px] font-medium text-foreground").children("Ready for desk verification"),
                  h.span
                    .class("text-xs text-muted-foreground")
                    .children(
                      `All ${plural(done, "photo")} submitted. Confirm their card to unlock the contact sheet.`,
                    ),
                ),
              UiButton(h, {
                variant: "solid",
                class: "h-8 self-start px-3 text-xs",
                onClick: opts.onVerify,
                children: [IconCheck(h, { size: 13, stroke: 2.5 }), " Verify participant"],
              }),
            )
        : null;

  return h.aside
    .attr("aria-label", "Participant inspector")
    .class("flex flex-col border-t border-border bg-page/70 lg:border-t-0 lg:border-s")
    .children(
      attentionCard,
      h.section.class("flex flex-col gap-3 border-b border-border/75 px-5 py-4.5").children(
        SectionHeading(h, "Details"),
        h.dl.class("grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-x-2.5 gap-y-2.5 text-[13px]").children(
          ...DetailRow(
            h,
            "Status",
            StatusPill(h, {
              tone: stateTones[participant.status],
              children: statusLabel,
            }),
          ),
          ...DetailRow(h, "Reference", h.span.class("font-mono text-xs").children(opts.reference)),
          ...DetailRow(
            h,
            "Email",
            h.span.class("flex min-w-0 items-center justify-end gap-1").children(
              h.span.attr("title", participant.email).class("min-w-0 truncate").children(participant.email),
              h.button
                .attr("type", "button")
                .attr("aria-label", "Copy email")
                .attr("title", "Copy email")
                .on("click", opts.onCopyEmail)
                .class(
                  "grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                )
                .children(IconCopy(h, { size: 13 })),
            ),
          ),
          ...DetailRow(
            h,
            "Sign-in",
            h.span
              .class("flex items-center justify-end gap-1.5")
              .children(
                participant.signed_in ? "Account" : "Guest link",
                !participant.signed_in
                  ? h.button
                      .attr("type", "button")
                      .on("click", opts.onResendLink)
                      .class(
                        "-me-1.5 cursor-pointer rounded-md px-1.5 py-0.5 text-xs font-medium text-blue-hour-ink transition-colors hover:bg-blue-hour/10 hover:text-foreground",
                      )
                      .children("Resend")
                  : null,
              ),
          ),
          ...(opts.competitionClass ? DetailRow(h, "Class", opts.competitionClass) : []),
          ...(opts.division ? DetailRow(h, "Division", opts.division) : []),
          ...(opts.cameras.length > 0
            ? DetailRow(
                h,
                opts.cameras.length === 1 ? "Camera" : "Cameras",
                h.span.class("min-w-0 truncate").children(opts.cameras.join(", ")),
              )
            : []),
        ),
      ),
      h.section
        .class("flex flex-col gap-3 border-b border-border/75 px-5 py-4.5")
        .children(
          SectionHeading(h, "Activity"),
          h.ol
            .class("flex flex-col")
            .children(...activities.map((entry, index) => ActivityRow(h, entry, index === activities.length - 1))),
        ),
      h.section.class("flex flex-col gap-2.5 px-5 py-4.5").children(
        SectionHeading(
          h,
          "Team note",
          opts.noteSaved ? h.span.class("text-[11px] font-medium text-leaf-ink").children("Saved") : undefined,
        ),
        UiTextarea(h, {
          "aria-label": "Note for the team",
          rows: 3,
          value: opts.note,
          placeholder: "A note for the team, like “lost their card, gave a new one”",
          class: "bg-card text-[13px]",
          onInput: opts.onNoteChange,
        }),
      ),
    );
};
