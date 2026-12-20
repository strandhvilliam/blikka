import { configFingerprint, resolveContactSheetConfig } from "@blikka/photos/contactSheet";
import * as Effect from "effect/Effect";
import * as Match from "effect/Match";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import type * as HtmlKeyboard from "effect/ui/html/HtmlKeyboard";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import { ClassesQuery } from "@/api/classes.ts";
import { errorText, trustedJson } from "@/api/client.ts";
import { CompetitionQuery } from "@/api/competitions.ts";
import {
  GenerateParticipantContactSheet,
  GetContactSheetDownload,
  paperSizeLabel,
  ParticipantContactSheetsQuery,
} from "@/api/contactSheets.ts";
import { DivisionsQuery } from "@/api/divisions.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import {
  DeleteParticipant,
  ParticipantQuery,
  ParticipantsQuery,
  ResendParticipantGuestLink,
  SaveParticipantNote,
  type Submission,
  SubmissionsQuery,
} from "@/api/participants.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { OverruleValidationFinding, ParticipantValidationQuery } from "@/api/validations.ts";
import { ActionsMenuView } from "@/components/ActionsMenu.ts";
import { Card } from "@/components/Card.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { IconArrowLeft, IconChevronLeft, IconChevronRight, IconListNumbers, IconPhotoOff } from "@/components/icons.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { copyWithToast, toastError, toastSuccess } from "@/components/ui/toast.ts";
import { competitionStatus } from "@/lib/competitionStatus.ts";
import { triggerFileDownload } from "@/lib/download.ts";
import { whileLive } from "@/lib/live.ts";
import { fullName } from "@/lib/names.ts";
import { NowShared } from "@/lib/now.ts";
import { formatReference } from "@/lib/reference.ts";
import { formatOrganizerFinding } from "@/lib/validationMessages.ts";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";
import { ChangeNumberForm } from "./ChangeNumber.ts";
import { exifFor, type PhotoIssue, type Viewing } from "./exif.ts";
import { adjacentParticipants, photoLayoutForTopics, stepViewing } from "./ParticipantPage.logic.ts";
import {
  EmptyCard,
  PhotoCard,
  PhotoView,
  SingleEmptyStage,
  SinglePhotoStage,
  SinglePhotoZoom,
} from "./ParticipantPhotos.ts";
import { NOTE_MAX_LENGTH, type NoteStatus, ParticipantRail } from "./ParticipantRail.ts";

const RefreshParticipant = Command.make(
  "participants/RefreshDetail",
  {
    args: {
      competitionId: Schema.String,
      participantId: Schema.String,
    },
  },
  ({ competitionId, participantId }) =>
    Effect.all(
      [
        ParticipantQuery.invalidate({ competitionId, id: participantId }),
        SubmissionsQuery.invalidate({ competitionId, participantId }),
        ParticipantValidationQuery.invalidate({ competitionId, participantId }),
        ParticipantContactSheetsQuery.invalidate({ competitionId, participantId }),
      ],
      { discard: true, concurrency: 8 },
    ).pipe(Effect.as(Component.noop)),
);

const RefreshContactSheets = Command.make(
  "participants/RefreshContactSheets",
  {
    args: {
      competitionId: Schema.String,
      participantId: Schema.String,
    },
  },
  ({ competitionId, participantId }) =>
    ParticipantContactSheetsQuery.invalidate({ competitionId, participantId }).pipe(Effect.as(Component.noop)),
);

const StartDownload = Command.make(
  "participants/DownloadContactSheet",
  {
    args: {
      url: Schema.String,
      filename: Schema.String,
    },
  },
  ({ url, filename }) =>
    Effect.sync(() => {
      triggerFileDownload(url, filename);
    }).pipe(Effect.as(Component.noop)),
);

const RetryParticipantPage = Command.make(
  "participants/RetryDetailPage",
  {
    args: {
      organizationId: Schema.String,
      competitionId: Schema.String,
      participantId: Schema.String,
    },
  },
  ({ organizationId, competitionId, participantId }) =>
    Effect.all(
      [
        OrganizationQuery.invalidate({ id: organizationId }),
        CompetitionQuery.invalidate({ id: competitionId }),
        ParticipantQuery.invalidate({ competitionId, id: participantId }),
        SubmissionsQuery.invalidate({ competitionId, participantId }),
        ParticipantValidationQuery.invalidate({ competitionId, participantId }),
        TopicsQuery.invalidate({ competitionId }),
        ClassesQuery.invalidate({ competitionId }),
        DivisionsQuery.invalidate({ competitionId }),
        ParticipantContactSheetsQuery.invalidate({ competitionId, participantId }),
      ],
      { discard: true, concurrency: 8 },
    ).pipe(Effect.as(Component.noop)),
);

const ParticipantPageMessage = UiSchema.TaggedEnum({
  SetMenuOpen: { open: Schema.Boolean },
  PickedMenuAction: { action: Schema.String },
  SetChangingNumber: { open: Schema.Boolean },
  SetConfirming: { open: Schema.Boolean },
  ConfirmedDelete: {},
  Deleted: {},
  FailedDelete: { message: Schema.String },
  OpenedPhoto: { viewing: trustedJson<Viewing>() },
  SteppedPhoto: { viewing: trustedJson<Viewing>() },
  SetViewOpen: { open: Schema.Boolean },
  SwitchedParticipant: { participantId: Schema.String },
  ToggledOverrule: { findingId: Schema.String, overruled: Schema.Boolean },
  OverruledFinding: {},
  FailedOverrule: {},
  CopiedEmail: { email: Schema.String },
  ClickedResendLink: { email: Schema.String },
  SucceededResendLink: { email: Schema.String },
  FailedResendLink: { message: Schema.String },
  ChangedNote: { value: Schema.String },
  CommitNote: { note: Schema.String },
  BlurredNote: { persisted: Schema.String },
  SavedNote: { saved: Schema.String },
  FailedSaveNote: {},
  ClearedSavedBadge: {},
  ClickedGenerateContactSheet: {},
  QueuedContactSheet: {},
  FailedGenerateContactSheet: {},
  ClickedDownloadContactSheet: { sheetId: Schema.String },
  ReadyContactSheetDownload: { url: Schema.String, filename: Schema.String },
  FailedDownloadContactSheet: {},
  TickContactSheets: {},
  ResetState: {},
  TickPoll: {},
  Retry: {},
});

const NoteSaveStateSchema = Schema.Literals(["idle", "saved", "error"]);

const ParticipantPageModelSchema = Schema.Struct({
  menuOpen: Schema.Boolean,
  confirming: Schema.Boolean,
  deleteError: Schema.NullOr(Schema.String),
  changingNumber: Schema.Boolean,
  // The photo in view outlives the dialog's open state, so it stays rendered while the dialog closes.
  viewing: Schema.NullOr(trustedJson<Viewing>()),
  viewOpen: Schema.Boolean,
  // Null while synced with the server's participant.note, so live polling never clobbers active typing.
  draftNote: Schema.NullOr(Schema.String),
  noteSaveState: NoteSaveStateSchema,
});

type ParticipantPageModel = typeof ParticipantPageModelSchema.Type;

const initialState: ParticipantPageModel = {
  menuOpen: false,
  confirming: false,
  deleteError: null,
  changingNumber: false,
  viewing: null,
  viewOpen: false,
  draftNote: null,
  noteSaveState: "idle",
};

export const ParticipantPage = Html.component({
  name: "ParticipantPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    orgSlug: Schema.String,
    competitionId: Schema.String,
    eventSlug: Schema.String,
    participantId: Schema.String,
  }),
  model: ParticipantPageModelSchema,
  message: ParticipantPageMessage,
  reads: {
    now: NowShared,
  },
  queries: {
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
    competition: {
      query: CompetitionQuery,
      args: ({ props }) => ({ id: props.competitionId }),
    },
    participant: {
      query: ParticipantQuery,
      args: ({ props }) => ({ competitionId: props.competitionId, id: props.participantId }),
    },
    participantsList: {
      query: ParticipantsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId, search: {} }),
    },
    submissions: {
      query: SubmissionsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId, participantId: props.participantId }),
    },
    validation: {
      query: ParticipantValidationQuery,
      args: ({ props }) => ({ competitionId: props.competitionId, participantId: props.participantId }),
    },
    topics: {
      query: TopicsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    classes: {
      query: ClassesQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    divisions: {
      query: DivisionsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    contactSheets: {
      query: ParticipantContactSheetsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId, participantId: props.participantId }),
    },
  },
}).make({
  init: () => ({ ...initialState }),
  onPropsChange: (next, previous) =>
    next.participantId !== previous.participantId || next.competitionId !== previous.competitionId
      ? ParticipantPageMessage.ResetState()
      : undefined,
  update: {
    SetMenuOpen: ($, { open }) => $.evolve({ menuOpen: open }),
    PickedMenuAction: ($, { action }) => {
      if (action === "change-number") {
        return $.evolve({ menuOpen: false, changingNumber: true });
      }

      if (action === "remove") {
        return $.evolve({ menuOpen: false, confirming: true, deleteError: null });
      }

      return $.evolve({ menuOpen: false });
    },
    SetChangingNumber: ($, { open }) => $.evolve({ changingNumber: open }),
    SetConfirming: ($, { open }) => $.evolve({ confirming: open, deleteError: open ? $.model.deleteError : null }),
    ConfirmedDelete: ($) =>
      $.evolve({ deleteError: null }).run(
        DeleteParticipant.make({
          competitionId: $.props.competitionId,
          id: $.props.participantId,
        }).pipe(
          Command.match({
            onSuccess: () => ParticipantPageMessage.Deleted(),
            onFailure: () =>
              ParticipantPageMessage.FailedDelete({
                message: "Couldn't remove the participant. Try again.",
              }),
          }),
        ),
      ),
    Deleted: ($) =>
      $.evolve({ confirming: false }).run(
        AppNavigation.EventParticipants.push({
          params: {
            orgSlug: $.props.orgSlug,
            eventSlug: $.props.eventSlug,
          },
          search: {},
        }).pipe(Command.asNoop),
      ),
    FailedDelete: ($, { message }) => $.evolve({ deleteError: message }),
    OpenedPhoto: ($, { viewing }) => $.evolve({ viewing, viewOpen: true }),
    SteppedPhoto: ($, { viewing }) => $.evolve({ viewing }),
    SetViewOpen: ($, { open }) => $.evolve({ viewOpen: open }),
    SwitchedParticipant: ($, { participantId }) =>
      $.run(
        AppNavigation.EventParticipant.push({
          params: {
            orgSlug: $.props.orgSlug,
            eventSlug: $.props.eventSlug,
            participantId,
          },
        }).pipe(Command.asNoop),
      ),
    ToggledOverrule: ($, { findingId, overruled }) =>
      $.run(
        OverruleValidationFinding.make({ findingId, overruled }).pipe(
          Command.match({
            onSuccess: () => ParticipantPageMessage.OverruledFinding(),
            onFailure: () => ParticipantPageMessage.FailedOverrule(),
          }),
        ),
      ),
    OverruledFinding: ($) => $.model,
    FailedOverrule: ($) => $.run(toastError("Couldn't update that check. Try again.")),
    CopiedEmail: ($, { email }) => $.run(copyWithToast(email, `Copied ${email}`)),
    ClickedResendLink: ($, { email }) =>
      $.run(
        ResendParticipantGuestLink.make({
          competitionId: $.props.competitionId,
          id: $.props.participantId,
        }).pipe(
          Command.match({
            onSuccess: () => ParticipantPageMessage.SucceededResendLink({ email }),
            onFailure: (error) =>
              ParticipantPageMessage.FailedResendLink({
                message: errorText(
                  error,
                  {
                    ParticipantSignedIn: "This participant is already signed in with an account.",
                    ParticipantNotRegistered: "This participant hasn't registered yet.",
                  },
                  "Couldn't send the guest link. Try again.",
                ),
              }),
          }),
        ),
      ),
    SucceededResendLink: ($, { email }) => $.run(toastSuccess(`Guest link sent to ${email}`)),
    FailedResendLink: ($, { message }) => $.run(toastError(message)),
    ChangedNote: ($, { value }) => $.evolve({ draftNote: value, noteSaveState: "idle" }),
    CommitNote: ($, { note }) =>
      $.evolve({ noteSaveState: "idle" }).run(
        SaveParticipantNote.make({
          competitionId: $.props.competitionId,
          id: $.props.participantId,
          note,
        }).pipe(
          Command.match({
            onSuccess: () => ParticipantPageMessage.SavedNote({ saved: note }),
            onFailure: () => ParticipantPageMessage.FailedSaveNote(),
          }),
        ),
      ),
    BlurredNote: ($, { persisted }) => {
      if ($.model.draftNote === null) {
        return $.model;
      }

      const trimmed = $.model.draftNote.trim();

      if (trimmed === persisted) {
        return $.evolve({ draftNote: null });
      }

      if (trimmed.length > NOTE_MAX_LENGTH) {
        return $.model;
      }

      return $.evolve({ noteSaveState: "idle" }).run(
        SaveParticipantNote.make({
          competitionId: $.props.competitionId,
          id: $.props.participantId,
          note: trimmed,
        }).pipe(
          Command.match({
            onSuccess: () => ParticipantPageMessage.SavedNote({ saved: trimmed }),
            onFailure: () => ParticipantPageMessage.FailedSaveNote(),
          }),
        ),
      );
    },
    SavedNote: ($, { saved }) => {
      const stillMatches = $.model.draftNote !== null && $.model.draftNote.trim() === saved;

      return stillMatches
        ? $.evolve({ draftNote: null, noteSaveState: "saved" })
        : $.evolve({ noteSaveState: "saved" });
    },
    FailedSaveNote: ($) => $.evolve({ noteSaveState: "error" }).run(toastError("Couldn't save the note. Try again.")),
    ClearedSavedBadge: ($) => ($.model.noteSaveState === "saved" ? $.evolve({ noteSaveState: "idle" }) : $.model),
    ClickedGenerateContactSheet: ($) =>
      $.run(
        GenerateParticipantContactSheet.make({
          participantId: $.props.participantId,
        }).pipe(
          Command.match({
            onSuccess: () => ParticipantPageMessage.QueuedContactSheet(),
            onFailure: () => ParticipantPageMessage.FailedGenerateContactSheet(),
          }),
        ),
      ),
    QueuedContactSheet: ($) => $.run(toastSuccess("Generating contact sheet")),
    FailedGenerateContactSheet: ($) => $.run(toastError("Couldn't start contact sheet generation. Try again.")),
    ClickedDownloadContactSheet: ($, { sheetId }) =>
      $.run(
        GetContactSheetDownload.make({ id: sheetId }).pipe(
          Command.match({
            onSuccess: ({ url, filename }) => ParticipantPageMessage.ReadyContactSheetDownload({ url, filename }),
            onFailure: () => ParticipantPageMessage.FailedDownloadContactSheet(),
          }),
        ),
      ),
    ReadyContactSheetDownload: ($, { url, filename }) => $.run(StartDownload.make({ url, filename })),
    FailedDownloadContactSheet: ($) => $.run(toastError("Couldn't prepare the contact sheet download. Try again.")),
    TickContactSheets: ($) =>
      $.run(
        RefreshContactSheets.make({
          competitionId: $.props.competitionId,
          participantId: $.props.participantId,
        }),
      ),
    ResetState: ($) => $.set({ ...initialState }),
    TickPoll: ($) =>
      $.run(
        RefreshParticipant.make({
          competitionId: $.props.competitionId,
          participantId: $.props.participantId,
        }),
      ),
    Retry: ($) =>
      $.run(
        RetryParticipantPage.make({
          organizationId: $.props.organizationId,
          competitionId: $.props.competitionId,
          participantId: $.props.participantId,
        }),
      ),
  },
  subscriptions: ({ props, model, queries }) => {
    const competition = AsyncResult.isSuccess(queries.competition) ? queries.competition.value : null;
    const liveInterval = competition ? whileLive(competition) : undefined;

    const keyRows: Array<HtmlKeyboard.Shortcut<typeof ParticipantPageMessage.Type>> = [];

    if (
      !model.viewOpen &&
      !model.confirming &&
      !model.changingNumber &&
      !model.menuOpen &&
      AsyncResult.isSuccess(queries.participant) &&
      AsyncResult.isSuccess(queries.participantsList)
    ) {
      const adjacent = adjacentParticipants(
        queries.participantsList.value.items,
        queries.participant.value.id,
        queries.participantsList.value.pagination.total_count,
      );

      if (adjacent?.prevId) {
        keyRows.push({
          key: "[",
          message: ParticipantPageMessage.SwitchedParticipant({ participantId: adjacent.prevId }),
        });
      }

      if (adjacent?.nextId) {
        keyRows.push({
          key: "]",
          message: ParticipantPageMessage.SwitchedParticipant({ participantId: adjacent.nextId }),
        });
      }
    }

    if (
      model.viewOpen &&
      model.viewing !== null &&
      AsyncResult.isSuccess(queries.participant) &&
      AsyncResult.isSuccess(queries.submissions) &&
      AsyncResult.isSuccess(queries.topics) &&
      AsyncResult.isSuccess(queries.classes)
    ) {
      const person = queries.participant.value;
      const inClass = queries.classes.value.find((entry) => entry.id === person.class_id);
      const offset = inClass ? inClass.first_position - 1 : 0;

      const activeTopics = inClass
        ? queries.topics.value.slice(offset, offset + inClass.topic_count)
        : queries.topics.value;

      const submissionFor = new Map(queries.submissions.value.map((submission) => [submission.topic_id, submission]));

      const orderedViewings: Array<Viewing> = [];

      for (const [index, topic] of activeTopics.entries()) {
        const submission = submissionFor.get(topic.id);

        if (submission !== undefined) {
          orderedViewings.push({ position: offset + index + 1, name: topic.name, submission });
        }
      }

      const prev = stepViewing(orderedViewings, model.viewing.submission.topic_id, -1);
      const next = stepViewing(orderedViewings, model.viewing.submission.topic_id, 1);

      if (prev !== null) {
        keyRows.push({
          key: "ArrowLeft",
          message: ParticipantPageMessage.SteppedPhoto({ viewing: prev }),
          whileModal: true,
        });
      }

      if (next !== null) {
        keyRows.push({
          key: "ArrowRight",
          message: ParticipantPageMessage.SteppedPhoto({ viewing: next }),
          whileModal: true,
        });
      }
    }

    const persistedNote = AsyncResult.isSuccess(queries.participant) ? queries.participant.value.note : null;

    const canWriteNote =
      AsyncResult.isSuccess(queries.organization) &&
      queries.organization.value.permissions.includes("participants:write");

    const trimmedDraft = model.draftNote !== null ? model.draftNote.trim() : null;

    const needsNoteSave =
      canWriteNote &&
      model.noteSaveState !== "error" &&
      persistedNote !== null &&
      trimmedDraft !== null &&
      trimmedDraft !== persistedNote &&
      trimmedDraft.length <= NOTE_MAX_LENGTH;

    const sheetsInFlight =
      AsyncResult.isSuccess(queries.contactSheets) &&
      queries.contactSheets.value.some((sheet) => sheet.status === "pending" || sheet.status === "rendering");

    return [
      keyRows.length > 0 && HtmlSubscription.keySequences(keyRows),
      needsNoteSave &&
        Subscription.make("debounce-participant-note", [props.participantId, trimmedDraft], ([, note]) =>
          Stream.fromEffect(Effect.sleep("700 millis")).pipe(Stream.as(ParticipantPageMessage.CommitNote({ note }))),
        ),
      model.noteSaveState === "saved" &&
        !needsNoteSave &&
        Subscription.make("clear-note-saved-badge", [props.participantId, persistedNote ?? ""], () =>
          Stream.fromEffect(Effect.sleep("2500 millis")).pipe(Stream.as(ParticipantPageMessage.ClearedSavedBadge())),
        ),
      sheetsInFlight &&
        Subscription.make("participant-contact-sheets-poll", [props.competitionId, props.participantId], () =>
          Stream.tick("2 seconds").pipe(Stream.drop(1), Stream.as(ParticipantPageMessage.TickContactSheets())),
        ),
      liveInterval !== undefined &&
        Subscription.make("participant-live-poll", [props.competitionId, props.participantId], () =>
          Stream.tick(liveInterval).pipe(Stream.drop(1), Stream.as(ParticipantPageMessage.TickPoll())),
        ),
    ];
  },
  view: (h, model) => {
    const {
      organization,
      competition,
      participant,
      participantsList,
      submissions,
      validation,
      topics,
      classes,
      divisions,
    } = h.queries;

    if (
      AsyncResult.isFailure(organization) ||
      AsyncResult.isFailure(competition) ||
      AsyncResult.isFailure(participant) ||
      AsyncResult.isFailure(submissions) ||
      AsyncResult.isFailure(validation) ||
      AsyncResult.isFailure(topics) ||
      AsyncResult.isFailure(classes) ||
      AsyncResult.isFailure(divisions)
    ) {
      return h.div
        .class(
          "flex min-h-0 flex-1 flex-col bg-sheet lg:overflow-hidden lg:rounded-2xl lg:shadow-(--dashboard-sheet-shadow) lg:[corner-shape:squircle]",
        )
        .children(RouteError(h, ParticipantPageMessage.Retry()));
    }

    if (
      !AsyncResult.isSuccess(organization) ||
      !AsyncResult.isSuccess(competition) ||
      !AsyncResult.isSuccess(participant) ||
      !AsyncResult.isSuccess(submissions) ||
      !AsyncResult.isSuccess(validation) ||
      !AsyncResult.isSuccess(topics) ||
      !AsyncResult.isSuccess(classes) ||
      !AsyncResult.isSuccess(divisions)
    ) {
      return h.div
        .class(
          "flex min-h-0 flex-1 flex-col bg-sheet lg:overflow-hidden lg:rounded-2xl lg:shadow-(--dashboard-sheet-shadow) lg:[corner-shape:squircle]",
        )
        .children(RoutePending(h));
    }

    const org = organization.value;
    const event = competition.value;
    const person = participant.value;
    const submissionItems = submissions.value;
    const validationData = validation.value;
    const allTopics = topics.value;
    const classItems = classes.value;
    const divisionItems = divisions.value;
    const inClass = classItems.find((entry) => entry.id === person.class_id);
    const division = divisionItems.find((entry) => entry.id === person.division_id);
    const offset = inClass ? inClass.first_position - 1 : 0;
    const activeTopics = inClass ? allTopics.slice(offset, offset + inClass.topic_count) : allTopics;
    const canWrite = org.permissions.includes("participants:write");
    const params = { orgSlug: h.props.orgSlug, eventSlug: h.props.eventSlug };
    const submissionFor = new Map(submissionItems.map((submission) => [submission.topic_id, submission]));

    const topicMetaById = new Map(
      activeTopics.map((topic, index) => [topic.id, { position: offset + index + 1, name: topic.name }]),
    );

    const now = new Date(h.reads.now);
    const live = competitionStatus(event, now) === "Live";
    const name = fullName(person) || person.email;
    const reference = formatReference(event, person.reference);
    const done = person.topics.filter((status) => status === "done").length;
    const open = person.topics.filter((status) => status === "open").length;
    // Someone who never registered has every topic past its window, but they didn't miss them.
    const missed = person.registered_at ? person.topics.filter((status) => status === "missed").length : 0;
    // The soonest deadline belongs to every open topic only when there is one, as in a sequence.
    const until = open === 1 && person.open_until ? new Date(person.open_until) : null;

    const openPhoto = (position: number, topicName: string, submission: Submission) =>
      ParticipantPageMessage.OpenedPhoto({ viewing: { position, name: topicName, submission } });

    const orderedViewings: Array<Viewing> = [];

    for (const [index, topic] of activeTopics.entries()) {
      const submission = submissionFor.get(topic.id);

      if (submission !== undefined) {
        orderedViewings.push({ position: offset + index + 1, name: topic.name, submission });
      }
    }

    const issues: ReadonlyArray<PhotoIssue> = validationData.findings.map((finding) => {
      const firstTopicId = finding.topic_ids.length === 1 ? finding.topic_ids[0] : undefined;
      const meta = firstTopicId ? topicMetaById.get(firstTopicId) : undefined;
      const submission = firstTopicId ? (submissionFor.get(firstTopicId) ?? null) : null;

      return {
        id: finding.id,
        position: meta?.position ?? null,
        topic: meta?.name ?? null,
        text: formatOrganizerFinding(finding, event.time_zone),
        submission,
        overruled: finding.overruled_at !== null,
      };
    });

    const activeFlagsByTopic = new Map<string, Array<string>>();
    const issuesByTopic = new Map<string, Array<PhotoIssue>>();

    for (const [index, finding] of validationData.findings.entries()) {
      const issue = issues[index];
      const text = formatOrganizerFinding(finding, event.time_zone);

      for (const topicId of finding.topic_ids) {
        if (issue !== undefined) {
          const topicIssues = issuesByTopic.get(topicId);

          if (topicIssues !== undefined) {
            topicIssues.push(issue);
          } else {
            issuesByTopic.set(topicId, [issue]);
          }
        }

        if (finding.overruled_at !== null) {
          continue;
        }

        const list = activeFlagsByTopic.get(topicId);

        if (list !== undefined) {
          list.push(text);
        } else {
          activeFlagsByTopic.set(topicId, [text]);
        }
      }
    }

    const cameras = [
      ...new Set(
        submissionItems.flatMap((submission) => {
          const camera = exifFor(submission).camera;

          return camera !== null ? [camera] : [];
        }),
      ),
    ];

    const layout = photoLayoutForTopics(activeTopics.length);
    const singleTopic = layout === "single";
    const onlyTopic = singleTopic ? (activeTopics[0] ?? null) : null;
    const onlySubmission = onlyTopic ? (submissionFor.get(onlyTopic.id) ?? null) : null;

    const adjacent = AsyncResult.isSuccess(participantsList)
      ? adjacentParticipants(participantsList.value.items, person.id, participantsList.value.pagination.total_count)
      : null;

    const viewingIndex = model.viewing
      ? orderedViewings.findIndex((entry) => entry.submission.topic_id === model.viewing?.submission.topic_id)
      : -1;

    const stepLightbox = (delta: -1 | 1) => {
      const next = model.viewing ? stepViewing(orderedViewings, model.viewing.submission.topic_id, delta) : null;

      return next !== null
        ? ParticipantPageMessage.SteppedPhoto({ viewing: next })
        : ParticipantPageMessage.SetViewOpen({ open: true });
    };

    const noteValue = model.draftNote ?? person.note;

    const noteStatus: NoteStatus = h.isRunning(SaveParticipantNote)
      ? "saving"
      : model.noteSaveState === "error"
        ? "error"
        : model.noteSaveState === "saved" && model.draftNote === null
          ? "saved"
          : "idle";

    const savedSheetConfig = resolveContactSheetConfig(event.contact_sheet_config);
    const currentSheetHash = configFingerprint(savedSheetConfig);

    const participantContactSheet = AsyncResult.isSuccess(h.queries.contactSheets)
      ? (h.queries.contactSheets.value[0] ?? null)
      : null;

    const participantContactSheetStale =
      participantContactSheet !== null &&
      participantContactSheet.status === "ready" &&
      participantContactSheet.config_hash !== currentSheetHash;

    const backHref = AppRoute.EventParticipants.href({ params, search: {} });

    const participantHref = (participantId: string) =>
      AppRoute.EventParticipant.href({
        params: { ...params, participantId },
      });

    return h.div.class("flex min-h-0 flex-1 flex-col lg:h-full").children(
      h.div.class("grid min-h-0 flex-1 lg:h-full lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:gap-2.5").children(
        h.div
          .class(
            "flex min-h-0 min-w-0 flex-1 flex-col bg-sheet lg:h-full lg:overflow-hidden lg:rounded-2xl lg:shadow-(--dashboard-sheet-shadow) lg:[corner-shape:squircle]",
          )
          .children(
            h.header
              .class(
                "sticky top-0 z-20 flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/75 bg-sheet px-4 py-2.5 md:px-6 lg:static",
              )
              .children(
                h.div.class("flex min-w-0 items-center gap-2.5").children(
                  h.a
                    .attr("href", backHref)
                    .attr("aria-label", "Back to participants")
                    .class(
                      "-ms-1.5 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                    )
                    .children(IconArrowLeft(h, { size: 18 })),
                  h.h1
                    .class("flex min-w-0 items-baseline gap-2.5 text-[17px] leading-6 font-semibold tracking-[-0.02em]")
                    .children(
                      h.span.class("shrink-0 font-mono text-sm font-medium text-muted-foreground").children(reference),
                      h.span.class("min-w-0 truncate").children(name),
                    ),
                ),
                h.div.class("flex shrink-0 items-center gap-2").children(
                  adjacent
                    ? h.nav
                        .attr("aria-label", "Switch participant")
                        .class("inline-flex h-8.5 items-center gap-0.5 rounded-full border border-border bg-card p-0.5")
                        .children(
                          adjacent.prevId
                            ? h.a
                                .attr("href", participantHref(adjacent.prevId))
                                .attr("aria-label", "Previous participant")
                                .attr("title", "Previous participant ([)")
                                .class(
                                  "grid size-7 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                                )
                                .children(IconChevronLeft(h, { size: 15 }))
                            : h.span
                                .attr("aria-disabled", "true")
                                .class("grid size-7 place-items-center rounded-full text-muted-foreground/35")
                                .children(IconChevronLeft(h, { size: 15 })),
                          h.span
                            .class("px-1.5 font-mono text-[11px] text-muted-foreground select-none")
                            .children(`${adjacent.position} / ${adjacent.total}`),
                          adjacent.nextId
                            ? h.a
                                .attr("href", participantHref(adjacent.nextId))
                                .attr("aria-label", "Next participant")
                                .attr("title", "Next participant (])")
                                .class(
                                  "grid size-7 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                                )
                                .children(IconChevronRight(h, { size: 15 }))
                            : h.span
                                .attr("aria-disabled", "true")
                                .class("grid size-7 place-items-center rounded-full text-muted-foreground/35")
                                .children(IconChevronRight(h, { size: 15 })),
                        )
                    : null,
                  canWrite
                    ? h.div.style({ display: "contents" }).children(
                        ActionsMenuView(h, {
                          key: "participant-actions",
                          open: model.menuOpen,
                          label: `Actions for ${name}`,
                          items: [
                            { value: "change-number", label: "Change number" },
                            { value: "remove", label: "Remove participant", destructive: true },
                          ],
                          onOpenChange: (isOpen) => ParticipantPageMessage.SetMenuOpen({ open: isOpen }),
                          onPick: (action) => ParticipantPageMessage.PickedMenuAction({ action }),
                        }),
                        FormDialogView(h, {
                          key: "change-number-dialog",
                          open: model.changingNumber,
                          title: "Change number",
                          description: `Give ${name} the number on their card or bib. New participants carry on from the highest number.`,
                          onOpenChange: (isOpen) => ParticipantPageMessage.SetChangingNumber({ open: isOpen }),
                          children: model.changingNumber
                            ? ChangeNumberForm(h, {
                                key: `change-number-${person.id}-${person.reference}`,
                                props: { participant: person, format: event },
                                onEmit: {
                                  Done: () => ParticipantPageMessage.SetChangingNumber({ open: false }),
                                },
                              })
                            : null,
                        }),
                      )
                    : null,
                ),
              ),
            h.section
              .attr("aria-label", "Photos")
              .class("flex min-w-0 flex-1 flex-col gap-5 px-4 py-5 md:px-7 md:py-6 lg:min-h-0 lg:overflow-y-auto")
              .children(
                activeTopics.length === 0
                  ? Card(h, {
                      children: EmptyState(h, {
                        icon: IconListNumbers,
                        title: "No topics yet",
                        description: "Add topics to the event first.",
                      }),
                    })
                  : !person.registered_at
                    ? Card(h, {
                        children: EmptyState(h, {
                          icon: IconPhotoOff,
                          title: "Not registered yet",
                          description: singleTopic
                            ? "Their photo shows here once they register and upload."
                            : "Their photos show here once they register and start uploading.",
                        }),
                      })
                    : singleTopic && onlyTopic !== null
                      ? onlySubmission !== null
                        ? SinglePhotoStage(h, {
                            name: onlyTopic.name,
                            submission: onlySubmission,
                            flag: activeFlagsByTopic.get(onlyTopic.id)?.[0] ?? null,
                            timeZone: event.time_zone,
                            onOpen: openPhoto(offset + 1, onlyTopic.name, onlySubmission),
                          })
                        : SingleEmptyStage(h, {
                            name: onlyTopic.name,
                            status: person.topics[0] ?? "locked",
                            until,
                            now,
                          })
                      : h.ol
                          .class(
                            `grid grid-cols-2 gap-4 ${Match.value(layout).pipe(
                              Match.when("2", () => "md:grid-cols-2"),
                              Match.when("3", () => "md:grid-cols-3"),
                              Match.orElse(() => "md:grid-cols-4"),
                            )}`,
                          )
                          .children(
                            ...activeTopics.map((topic, index) => {
                              const position = offset + index + 1;
                              const submission = submissionFor.get(topic.id);

                              return h.li
                                .key(topic.id)
                                .class("flex min-w-0")
                                .children(
                                  submission
                                    ? PhotoCard(h, {
                                        position,
                                        name: topic.name,
                                        submission,
                                        flag: activeFlagsByTopic.get(topic.id)?.[0] ?? null,
                                        timeZone: event.time_zone,
                                        onOpen: openPhoto(position, topic.name, submission),
                                      })
                                    : EmptyCard(h, {
                                        position,
                                        name: topic.name,
                                        status: person.topics[index] ?? "locked",
                                        until,
                                        now,
                                      }),
                                );
                            }),
                          ),
              ),
          ),
        ParticipantRail(h, {
          participant: person,
          reference,
          topics: activeTopics,
          singleTopic,
          singleSubmission: onlySubmission,
          offset,
          done,
          missed,
          until,
          now,
          live,
          timeZone: event.time_zone,
          competitionClass: inClass?.name ?? null,
          division: division?.name ?? null,
          cameras,
          validationStatus: validationData.status,
          issues,
          canWrite,
          overruling: h.isRunning(OverruleValidationFinding),
          resendingLink: h.isRunning(ResendParticipantGuestLink),
          note: noteValue,
          noteStatus,
          contactSheetStyleLabel: paperSizeLabel(savedSheetConfig.preset),
          contactSheetStale: participantContactSheetStale,
          contactSheetsHref: AppRoute.EventContactSheets.href({ params }),
          contactSheet: participantContactSheet,
          generatingContactSheet: h.isRunning(GenerateParticipantContactSheet),
          downloadingContactSheet: h.isRunning(GetContactSheetDownload),
          onGenerateContactSheet: ParticipantPageMessage.ClickedGenerateContactSheet(),
          onDownloadContactSheet: (sheetId) => ParticipantPageMessage.ClickedDownloadContactSheet({ sheetId }),
          onCopyEmail: ParticipantPageMessage.CopiedEmail({ email: person.email }),
          onResendLink: ParticipantPageMessage.ClickedResendLink({ email: person.email }),
          onNoteChange: (value) => ParticipantPageMessage.ChangedNote({ value }),
          onNoteBlur: ParticipantPageMessage.BlurredNote({ persisted: person.note }),
          onNoteRetry: ParticipantPageMessage.CommitNote({ note: noteValue.trim() }),
          onOverrule: (findingId, overruled) => ParticipantPageMessage.ToggledOverrule({ findingId, overruled }),
          onOpenPhoto: openPhoto,
        }),
      ),
      singleTopic
        ? SinglePhotoZoom(h, {
            viewing: model.viewing,
            open: model.viewOpen,
            onOpenChange: (isOpen) => ParticipantPageMessage.SetViewOpen({ open: isOpen }),
          })
        : PhotoView(h, {
            viewing: model.viewing,
            open: model.viewOpen,
            currentIndex: viewingIndex,
            total: orderedViewings.length,
            onOpenChange: (isOpen) => ParticipantPageMessage.SetViewOpen({ open: isOpen }),
            onStep: orderedViewings.length > 1 ? stepLightbox : undefined,
            issues: model.viewing ? issuesByTopic.get(model.viewing.submission.topic_id) : undefined,
            canOverrule: canWrite,
            overruling: h.isRunning(OverruleValidationFinding),
            onOverrule: (findingId, overruled) => ParticipantPageMessage.ToggledOverrule({ findingId, overruled }),
            timeZone: event.time_zone,
          }),
      ConfirmDialogView(h, {
        key: "remove-participant-dialog",
        open: model.confirming,
        title: `Remove ${name}?`,
        description:
          "They're removed from the event and their submissions stop counting. They can register again with the same email.",
        action: "Yes, remove",
        pending: h.isRunning(DeleteParticipant),
        error: model.deleteError,
        onOpenChange: (isOpen) => ParticipantPageMessage.SetConfirming({ open: isOpen }),
        onConfirm: ParticipantPageMessage.ConfirmedDelete(),
      }),
    );
  },
});
