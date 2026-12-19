import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import { ClassesQuery } from "@/api/classes.ts";
import { trustedJson } from "@/api/client.ts";
import { CompetitionQuery } from "@/api/competitions.ts";
import { DivisionsQuery } from "@/api/divisions.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { DeleteParticipant, ParticipantQuery, type Submission, SubmissionsQuery } from "@/api/participants.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { OverruleValidationFinding, ParticipantValidationQuery } from "@/api/validations.ts";
import { ActionsMenuView } from "@/components/ActionsMenu.ts";
import { Card } from "@/components/Card.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { IconArrowLeft, IconListNumbers, IconPhotoOff } from "@/components/icons.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { toastError } from "@/components/ui/toast.ts";
import { competitionStatus } from "@/lib/competitionStatus.ts";
import { whileLive } from "@/lib/live.ts";
import { fullName } from "@/lib/names.ts";
import { NowShared } from "@/lib/now.ts";
import { formatReference } from "@/lib/reference.ts";
import { formatOrganizerFinding } from "@/lib/validationMessages.ts";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";
import { ChangeNumberForm } from "./ChangeNumber.ts";
import { exifFor, type Viewing } from "./exif.ts";
import { EmptyCard, PhotoCard, PhotoView } from "./ParticipantPhotos.ts";
import { ParticipantRail, type PhotoIssue } from "./ParticipantRail.ts";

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
      ],
      { discard: true, concurrency: 8 },
    ).pipe(Effect.as(Component.noop)),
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
  SetViewOpen: { open: Schema.Boolean },
  ToggledOverrule: { findingId: Schema.String, overruled: Schema.Boolean },
  OverruledFinding: {},
  FailedOverrule: {},
  Verified: {},
  ChangedNote: { value: Schema.String },
  ResetState: {},
  TickPoll: {},
  Retry: {},
});

const ParticipantPageModelSchema = Schema.Struct({
  menuOpen: Schema.Boolean,
  confirming: Schema.Boolean,
  deleteError: Schema.NullOr(Schema.String),
  changingNumber: Schema.Boolean,
  // The photo in view outlives the dialog's open state, so it stays rendered while the dialog closes.
  viewing: Schema.NullOr(trustedJson<Viewing>()),
  viewOpen: Schema.Boolean,
  verifiedNow: Schema.NullOr(Schema.Number),
  note: Schema.String,
});

type ParticipantPageModel = typeof ParticipantPageModelSchema.Type;

const initialState: ParticipantPageModel = {
  menuOpen: false,
  confirming: false,
  deleteError: null,
  changingNumber: false,
  viewing: null,
  viewOpen: false,
  verifiedNow: null,
  note: "",
};

export const ParticipantPage = Html.component({
  name: "ParticipantPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    competitionId: Schema.String,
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
            organizationId: $.props.organizationId,
            competitionId: $.props.competitionId,
          },
          search: {},
        }).pipe(Command.asNoop),
      ),
    FailedDelete: ($, { message }) => $.evolve({ deleteError: message }),
    OpenedPhoto: ($, { viewing }) => $.evolve({ viewing, viewOpen: true }),
    SetViewOpen: ($, { open }) => $.evolve({ viewOpen: open }),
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
    Verified: ($) => $.evolve({ verifiedNow: $.reads.now }),
    ChangedNote: ($, { value }) => $.evolve({ note: value }),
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
  subscriptions: ({ props, queries }) => {
    const competition = AsyncResult.isSuccess(queries.competition) ? queries.competition.value : null;
    const liveInterval = competition ? whileLive(competition) : undefined;

    return [
      liveInterval !== undefined &&
        Subscription.make("participant-live-poll", [props.competitionId, props.participantId], () =>
          Stream.tick(liveInterval).pipe(Stream.drop(1), Stream.as(ParticipantPageMessage.TickPoll())),
        ),
    ];
  },
  view: (h, model) => {
    const { organization, competition, participant, submissions, validation, topics, classes, divisions } = h.queries;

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
      return RouteError(h, ParticipantPageMessage.Retry());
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
      return RoutePending(h);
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
    const params = { organizationId: event.organization_id, competitionId: event.id };
    const submissionFor = new Map(submissionItems.map((submission) => [submission.topic_id, submission]));

    const topicMetaById = new Map(
      activeTopics.map((topic, index) => [topic.id, { position: offset + index + 1, name: topic.name }]),
    );

    const now = new Date(h.reads.now);
    const name = fullName(person) || person.email;
    const done = person.topics.filter((status) => status === "done").length;
    const open = person.topics.filter((status) => status === "open").length;
    // Someone who never registered has every topic past its window, but they didn't miss them.
    const missed = person.registered_at ? person.topics.filter((status) => status === "missed").length : 0;
    // The soonest deadline belongs to every open topic only when there is one, as in a sequence.
    const until = open === 1 && person.open_until ? new Date(person.open_until) : null;

    const openPhoto = (position: number, topicName: string, submission: Submission) =>
      ParticipantPageMessage.OpenedPhoto({ viewing: { position, name: topicName, submission } });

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

    for (const finding of validationData.findings) {
      if (finding.overruled_at !== null) {
        continue;
      }

      const text = formatOrganizerFinding(finding, event.time_zone);

      for (const topicId of finding.topic_ids) {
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

    const backHref = AppRoute.EventParticipants.href({ params, search: {} });

    return h.div.class("flex flex-col gap-6").children(
      h.header.class("flex items-center gap-3").children(
        h.a
          .attr("href", backHref)
          .attr("aria-label", "Back to participants")
          .class(
            "-ms-2 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground",
          )
          .children(IconArrowLeft(h, { class: "size-5" })),
        h.h1
          .class("flex min-w-0 flex-1 items-baseline gap-3 text-[1.375rem] leading-7 font-semibold tracking-[-0.02em]")
          .children(
            h.span
              .class("shrink-0 font-mono text-lg font-medium text-muted-foreground")
              .children(formatReference(event, person.reference)),
            h.span.class("min-w-0 truncate").children(name),
          ),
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
      h.div.class("grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]").children(
        h.section
          .attr("aria-label", "Photos")
          .class("flex flex-col gap-3")
          .children(
            // Events run 8, 12 or 24 topics, so 2 and 4 columns always end on a full row.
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
                      description: "Their photos show here once they register and start uploading.",
                    }),
                  })
                : h.ol.class("grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4").children(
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
        ParticipantRail(h, {
          participant: person,
          topics: activeTopics,
          offset,
          done,
          missed,
          until,
          now,
          live: competitionStatus(event, now) === "Live",
          timeZone: event.time_zone,
          competitionClass: inClass?.name ?? null,
          division: division?.name ?? null,
          cameras,
          validationStatus: validationData.status,
          issues,
          canOverrule: canWrite,
          overruling: h.isRunning(OverruleValidationFinding),
          verifiedNow: model.verifiedNow,
          note: model.note,
          onVerify: ParticipantPageMessage.Verified(),
          onNoteChange: (value) => ParticipantPageMessage.ChangedNote({ value }),
          onOverrule: (findingId, overruled) => ParticipantPageMessage.ToggledOverrule({ findingId, overruled }),
          onOpenPhoto: openPhoto,
        }),
      ),
      PhotoView(h, {
        viewing: model.viewing,
        open: model.viewOpen,
        onOpenChange: (isOpen) => ParticipantPageMessage.SetViewOpen({ open: isOpen }),
        flags: model.viewing ? activeFlagsByTopic.get(model.viewing.submission.topic_id) : undefined,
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
