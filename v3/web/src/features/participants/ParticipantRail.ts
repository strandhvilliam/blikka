import type { ValidationStatus } from "@blikka/photos/validate";
import * as Match from "effect/Match";
import type * as Html from "effect/ui/html/Html";
import { type ContactSheet, paperSizeLabel } from "@/api/contactSheets.ts";
import type { Participant, Submission } from "@/api/participants.ts";
import { IconAlertTriangle, IconCopy, IconDownload } from "@/components/icons.ts";
import { StatusPill } from "@/components/StatusPill.ts";
import { UiButton, UiTextarea } from "@/components/ui/kit.ts";
import { toChildren, type UiChild, type UiChildren } from "@/components/ui/types.ts";
import { formatBytes, plural, position } from "@/lib/format.ts";
import { clock, formatIn } from "@/lib/timeZone.ts";
import { exifFor, type PhotoIssue } from "./exif.ts";
import { formatDuration } from "./ParticipantPage.logic.ts";
import { ExifDetails } from "./ParticipantPhotos.ts";
import { participantStates, stateTones } from "./participantState.ts";

export type { PhotoIssue } from "./exif.ts";

export type NoteStatus = "idle" | "saving" | "saved" | "error";

export const NOTE_MAX_LENGTH = 2000;

export type ParticipantRailOptions<M> = {
  readonly participant: Participant;
  readonly reference: string;
  readonly topics: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  readonly singleTopic: boolean;
  readonly singleSubmission: Submission | null;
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
  readonly canWrite: boolean;
  readonly overruling: boolean;
  readonly resendingLink: boolean;
  readonly note: string;
  readonly noteStatus: NoteStatus;
  readonly contactSheetStyleLabel: string;
  readonly contactSheetStale: boolean;
  readonly contactSheetsHref: string;
  readonly contactSheet: ContactSheet | null;
  readonly generatingContactSheet: boolean;
  readonly downloadingContactSheet: boolean;
  readonly onGenerateContactSheet: M;
  readonly onDownloadContactSheet: (sheetId: string) => M;
  readonly onCopyEmail: M;
  readonly onResendLink: M;
  readonly onNoteChange: (value: string) => M;
  readonly onNoteBlur: M;
  readonly onNoteRetry: M;
  readonly onOverrule: (findingId: string, overruled: boolean) => M;
  readonly onOpenPhoto: (position: number, name: string, submission: Submission) => M;
};

type ActivityDotTone = "done" | "now" | "warn" | "later";

const dotStyles: Readonly<Record<ActivityDotTone, string>> = {
  done: "bg-muted-foreground/55",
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

// Floating inspector side panel: contextual attention card, compact details, quiet chronological activity, team note.
export const ParticipantRail = <M>(h: Html.H<M>, opts: ParticipantRailOptions<M>) => {
  const { participant, topics, offset, done, missed, until, now, live, timeZone } = opts;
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

  // Only show photo checks in Activity when checks are actually enabled for this event.
  if (opts.validationStatus !== "none" && done > 0) {
    if (openIssues.length > 0) {
      activities.push({
        key: "checks-flagged",
        dot: "warn",
        title: `${plural(openIssues.length, "check")} flagged`,
        detail: h.span("Needs review above"),
      });
    } else if (opts.validationStatus === "unverified") {
      activities.push({
        key: "checks-unverified",
        dot: "warn",
        title: "Missing EXIF",
        detail: h.span(
          opts.singleTopic ? "Photo arrived without EXIF metadata" : "Photos arrived without EXIF metadata",
        ),
      });
    } else {
      activities.push({
        key: "checks-passed",
        dot: "done",
        title: "Photo checks passed",
        time: opts.singleTopic ? undefined : `${done}/${done}`,
        detail:
          overruledIssues.length === 0
            ? h.span(opts.singleTopic ? "All checks passed" : `All checks passed on ${plural(done, "photo")}`)
            : h.ul.class("flex flex-col gap-1 pt-0.5").children(
                ...overruledIssues.map((issue) =>
                  h.li
                    .key(issue.id)
                    .class("flex items-center gap-2 text-xs text-muted-foreground")
                    .children(
                      h.span
                        .class("min-w-0 flex-1 truncate line-through")
                        .children(
                          !opts.singleTopic && issue.position !== null
                            ? `${position(issue.position)} ${issue.text}`
                            : issue.text,
                        ),
                      opts.canWrite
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

  if (opts.singleTopic) {
    activities.push(
      done > 0
        ? {
            key: "photos",
            dot: "done",
            title: "Uploaded",
            time: lastAt ? clock(lastAt, timeZone) : undefined,
          }
        : current
          ? {
              key: "photos",
              dot: "now",
              title: "Waiting for upload",
              detail: until && until > now ? h.span(`${formatDuration(now, until)} left`) : undefined,
            }
          : missed > 0
            ? {
                key: "photos",
                dot: "warn",
                title: "Missed",
                detail: h.span("Window closed without an upload"),
              }
            : !registeredAt
              ? {
                  key: "photos",
                  dot: "later",
                  title: "Photo",
                  muted: true,
                  detail: h.span("Waiting to register"),
                }
              : {
                  key: "photos",
                  dot: "later",
                  title: "Not open yet",
                  muted: true,
                },
    );
  } else {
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
  }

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
                    !opts.singleTopic && issue.submission !== null && issue.position !== null && issue.topic !== null
                      ? h.button
                          .attr("type", "button")
                          .on("click", opts.onOpenPhoto(issue.position, issue.topic, issue.submission))
                          .class("min-w-0 flex-1 cursor-pointer text-start text-foreground hover:underline")
                          .children(
                            h.span.class("font-mono text-muted-foreground").children(position(issue.position)),
                            ` ${issue.text}`,
                          )
                      : h.span.class("min-w-0 flex-1 text-foreground").children(issue.text),
                    opts.canWrite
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
      : null;

  return h.aside
    .attr("aria-label", "Participant inspector")
    .class(
      "flex flex-col border-t border-border bg-sheet lg:h-full lg:min-h-0 lg:overflow-hidden lg:rounded-2xl lg:border-0 lg:shadow-(--dashboard-sheet-shadow) lg:[corner-shape:squircle]",
    )
    .children(
      h.div.class("flex min-h-0 flex-1 flex-col lg:overflow-y-auto").children(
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
              "Terms",
              participant.terms_accepted_at
                ? h.span
                    .attr("title", `Accepted ${formatIn(new Date(participant.terms_accepted_at), timeZone)}`)
                    .class("font-mono text-xs text-foreground")
                    .children(
                      participant.organizer_terms_version !== null
                        ? `Org v${participant.organizer_terms_version} · Blikka`
                        : "Blikka",
                    )
                : h.span.class("text-muted-foreground").children("Not accepted"),
            ),
            ...DetailRow(
              h,
              "Sign-in",
              participant.registered_at === null
                ? h.span.class("text-muted-foreground").children("Not registered")
                : h.span.class("flex items-center justify-end gap-1.5").children(
                    participant.signed_in ? "Account" : "Guest link",
                    !participant.signed_in && opts.canWrite
                      ? h.button
                          .attr("type", "button")
                          .disabled(opts.resendingLink)
                          .on("click", opts.onResendLink)
                          .class(
                            "-me-1.5 cursor-pointer rounded-md px-1.5 py-0.5 text-xs font-medium text-blue-hour-ink transition-colors hover:bg-blue-hour/10 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50",
                          )
                          .children(opts.resendingLink ? "Sending…" : "Resend")
                      : null,
                  ),
            ),
            ...(opts.competitionClass ? DetailRow(h, "Class", opts.competitionClass) : []),
            ...(opts.division ? DetailRow(h, "Division", opts.division) : []),
            ...(!opts.singleTopic && opts.cameras.length > 0
              ? DetailRow(
                  h,
                  opts.cameras.length === 1 ? "Camera" : "Cameras",
                  h.span.class("min-w-0 truncate").children(opts.cameras.join(", ")),
                )
              : []),
          ),
        ),
        opts.singleTopic && opts.singleSubmission !== null
          ? h.section
              .class("flex flex-col gap-3 border-b border-border/75 px-5 py-4.5")
              .children(
                SectionHeading(h, "Photo"),
                ExifDetails(h, { exif: exifFor(opts.singleSubmission), timeZone, layout: "rail" }),
              )
          : null,
        h.section.class("flex flex-col gap-3 border-b border-border/75 px-5 py-4.5").children(
          SectionHeading(
            h,
            "Contact sheet",
            h.a
              .attr("href", opts.contactSheetsHref)
              .class(
                "rounded-md px-1.5 py-0.5 text-[11px] font-medium text-blue-hour-ink no-underline transition-colors hover:bg-blue-hour/10 hover:text-foreground",
              )
              .children(`${opts.contactSheetStyleLabel} · Edit style`),
          ),
          h.div.class("flex flex-col gap-2.5").children(
            opts.contactSheet === null
              ? h.p
                  .class("text-xs text-muted-foreground")
                  .children(
                    done > 0
                      ? `No printable ${opts.contactSheetStyleLabel} contact sheet yet.`
                      : "Contact sheets can be generated once at least one photo is submitted.",
                  )
              : Match.value(opts.contactSheet.status).pipe(
                  Match.when("pending", () =>
                    h.div
                      .class("flex items-center justify-between gap-2 text-xs text-muted-foreground")
                      .children(
                        StatusPill(h, { tone: "upcoming", children: "Queued" }),
                        h.span("Waiting for renderer…"),
                      ),
                  ),
                  Match.when("rendering", () =>
                    h.div
                      .class("flex items-center justify-between gap-2 text-xs text-muted-foreground")
                      .children(
                        StatusPill(h, { tone: "live", children: "Rendering" }),
                        h.span("Building 300 DPI PDF…"),
                      ),
                  ),
                  Match.when("ready", () => {
                    const sheet = opts.contactSheet!;
                    const meta: Array<string> = [paperSizeLabel(sheet.paper_size)];

                    if (sheet.page_count !== null) {
                      meta.push(plural(sheet.page_count, "page"));
                    }

                    if (sheet.byte_size !== null) {
                      meta.push(formatBytes(sheet.byte_size));
                    }

                    return h.div
                      .class("flex items-center justify-between gap-2 text-xs text-muted-foreground")
                      .children(
                        opts.contactSheetStale
                          ? StatusPill(h, { tone: "upcoming", children: "Outdated" })
                          : StatusPill(h, { tone: "success", children: "Ready" }),
                        h.span.class("font-mono text-[11px] tabular-nums").children(meta.join(" · ")),
                      );
                  }),
                  Match.when("failed", () =>
                    h.div
                      .class("flex flex-col gap-1 text-xs")
                      .children(
                        h.div
                          .class("flex items-center justify-between gap-2")
                          .children(
                            StatusPill(h, { tone: "failure", children: "Failed" }),
                            h.span.class("text-muted-foreground").children("Try again"),
                          ),
                        opts.contactSheet?.error
                          ? h.p.class("text-[11.5px] text-burn").children(opts.contactSheet.error)
                          : null,
                      ),
                  ),
                  Match.exhaustive,
                ),
            h.div.class("flex flex-wrap items-center gap-2").children(
              opts.contactSheet?.status === "ready"
                ? UiButton(h, {
                    variant: opts.contactSheetStale ? "outline" : "solid",
                    class: "h-8 px-3 text-xs",
                    disabled: opts.downloadingContactSheet,
                    onClick: opts.onDownloadContactSheet(opts.contactSheet.id),
                    children: [
                      IconDownload(h, { size: 14 }),
                      opts.downloadingContactSheet ? "Preparing…" : "Download PDF",
                    ],
                  })
                : null,
              opts.canWrite && done > 0
                ? UiButton(h, {
                    variant: opts.contactSheet?.status === "ready" && !opts.contactSheetStale ? "outline" : "solid",
                    class: "h-8 px-3 text-xs",
                    disabled:
                      opts.generatingContactSheet ||
                      opts.contactSheet?.status === "pending" ||
                      opts.contactSheet?.status === "rendering",
                    onClick: opts.onGenerateContactSheet,
                    children: opts.generatingContactSheet
                      ? "Queuing…"
                      : opts.contactSheet === null
                        ? "Generate PDF"
                        : opts.contactSheetStale
                          ? "Update PDF"
                          : "Regenerate",
                  })
                : null,
            ),
          ),
        ),
        h.section
          .class("flex flex-col gap-3 border-b border-border/75 px-5 py-4.5 last:border-b-0")
          .children(
            SectionHeading(h, "Activity"),
            h.ol
              .class("flex flex-col")
              .children(...activities.map((entry, index) => ActivityRow(h, entry, index === activities.length - 1))),
          ),
        opts.canWrite || participant.note !== ""
          ? h.section.class("flex flex-col gap-2 px-5 py-4.5").children(
              SectionHeading(
                h,
                "Team note",
                Match.value(opts.noteStatus).pipe(
                  Match.when("saving", () =>
                    h.span.class("text-[11px] font-medium text-muted-foreground").children("Saving…"),
                  ),
                  Match.when("saved", () => h.span.class("text-[11px] font-medium text-leaf-ink").children("Saved")),
                  Match.when("error", () =>
                    h.span
                      .class("flex items-center gap-1.5 text-[11px] font-medium text-burn")
                      .children(
                        "Couldn't save",
                        h.button
                          .attr("type", "button")
                          .on("click", opts.onNoteRetry)
                          .class("cursor-pointer underline hover:text-foreground")
                          .children("Retry"),
                      ),
                  ),
                  Match.when("idle", () => undefined),
                  Match.exhaustive,
                ),
              ),
              opts.canWrite
                ? UiTextarea(h, {
                    "aria-label": "Note for the team",
                    rows: 3,
                    maxLength: NOTE_MAX_LENGTH,
                    invalid: opts.noteStatus === "error",
                    value: opts.note,
                    placeholder: "A note for the team, like “lost their card, gave a new one”",
                    class: "bg-card text-[13px]",
                    onInput: opts.onNoteChange,
                    onBlur: opts.onNoteBlur,
                  })
                : h.p
                    .class(
                      "rounded-lg border border-border bg-card px-3 py-2.5 text-[13px] whitespace-pre-wrap text-foreground",
                    )
                    .children(participant.note),
              (participant.note_updated_at && opts.note.trim().length > 0) || opts.note.length >= 1800
                ? h.div
                    .class("flex items-baseline justify-between gap-2 text-[11.5px] text-muted-foreground")
                    .children(
                      participant.note_updated_at && opts.note.trim().length > 0
                        ? h.span
                            .class("min-w-0 truncate")
                            .children(
                              `Updated ${formatIn(participant.note_updated_at, timeZone)}${
                                participant.note_updated_by ? ` by ${participant.note_updated_by}` : ""
                              }`,
                            )
                        : h.span(),
                      opts.note.length >= 1800
                        ? h.span
                            .class(
                              `shrink-0 font-mono text-[11px] ${opts.note.length >= NOTE_MAX_LENGTH ? "text-burn" : ""}`,
                            )
                            .children(`${opts.note.length}/${NOTE_MAX_LENGTH}`)
                        : null,
                    )
                : null,
            )
          : null,
      ),
    );
};
