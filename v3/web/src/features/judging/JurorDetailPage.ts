import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { ClassesQuery } from "@/api/classes.ts";
import { ApiError, errorText } from "@/api/client.ts";
import { CompetitionQuery } from "@/api/competitions.ts";
import { DivisionsQuery } from "@/api/divisions.ts";
import {
  type JurorAssignment,
  type JurorBallot,
  jurorLink,
  JurorsQuery,
  type JurorVoteEntry,
  JurorVotesQuery,
  RenewJurorLink,
  RevokeJuror,
  UpdateJuror,
} from "@/api/jurors.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { RoundsQuery } from "@/api/rounds.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { ActionsMenuView } from "@/components/ActionsMenu.ts";
import { Card } from "@/components/Card.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import {
  IconArrowLeft,
  IconCheck,
  IconChevronRight,
  IconCircleCheckFilled,
  IconCopy,
  IconCrownFilled,
  IconExternalLink,
  IconLink,
  IconPencil,
  IconX,
} from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { UiButton, UiField, UiInput } from "@/components/ui/kit.ts";
import { copyWithToast, toastError } from "@/components/ui/toast.ts";
import { fullName } from "@/lib/names.ts";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";
import { ballotSliceId, ballotSliceName, buildOptionGroups, optionKey, summarizeSelected } from "./jurors.logic.ts";

// mock: seeded Picsum photo stands in for uploaded files until submissions carry an image key.
const voteCardUrl = (submissionId: string) => `https://picsum.photos/seed/${submissionId}/560/420`;
const voteFullUrl = (submissionId: string) => `https://picsum.photos/seed/${submissionId}/1200/800`;

const RefreshJurorPage = Command.make(
  "judging/RefreshJurorPage",
  { args: { organizationId: Schema.String, competitionId: Schema.String, jurorId: Schema.String } },
  ({ organizationId, competitionId, jurorId }) =>
    Effect.all(
      [
        OrganizationQuery.invalidate({ id: organizationId }),
        CompetitionQuery.invalidate({ id: competitionId }),
        RoundsQuery.invalidate({ competitionId }),
        JurorsQuery.invalidate({ competitionId }),
        JurorVotesQuery.invalidate({ jurorId }),
        TopicsQuery.invalidate({ competitionId }),
        ClassesQuery.invalidate({ competitionId }),
        DivisionsQuery.invalidate({ competitionId }),
      ],
      { discard: true, concurrency: 8 },
    ),
);

const JurorDetailPageProps = Schema.Struct({
  organizationId: Schema.String,
  competitionId: Schema.String,
  jurorId: Schema.String,
});

const JurorDetailPageModel = Schema.Struct({
  linkUrl: Schema.NullOr(Schema.String),
  menuOpen: Schema.Boolean,
  dialogOpen: Schema.Boolean,
  name: Schema.String,
  note: Schema.String,
  selectedKeys: Schema.Array(Schema.String),
  formError: Schema.NullOr(Schema.String),
  previewKey: Schema.NullOr(Schema.String),
});

const JurorDetailPageMessage = UiSchema.TaggedEnum({
  ClickedCopyLink: { url: Schema.String },
  DismissedLink: {},
  SetMenuOpen: { open: Schema.Boolean },
  ClickedEdit: {},
  SetDialogOpen: { open: Schema.Boolean },
  UpdatedName: { value: Schema.String },
  UpdatedNote: { value: Schema.String },
  ToggledKey: { key: Schema.String },
  ToggledGroup: { keys: Schema.Array(Schema.String) },
  SubmittedEdit: {},
  SucceededUpdate: {},
  FailedEdit: { error: ApiError },
  ClickedRenewLink: {},
  SucceededRenewLink: { token: Schema.String },
  FailedRenewLink: {},
  PickedAction: { action: Schema.String },
  SucceededRevoke: {},
  FailedRevoke: {},
  OpenedPreview: { key: Schema.String },
  SetPreviewOpen: { open: Schema.Boolean },
  RetriedQueries: {},
});

const renderBallotStatus = <M>(h: Html.H<M>, ballot: JurorBallot) => {
  if (ballot.submitted_at !== null) {
    return h.span
      .class("inline-flex items-center gap-1.5 text-xs font-medium text-leaf-ink")
      .children(IconCircleCheckFilled(h, { size: 13, class: "shrink-0 text-leaf" }), "Submitted");
  }

  if (ballot.votes > 0) {
    return h.span
      .class("inline-flex items-center gap-1.5 text-xs font-medium text-blue-hour-ink tabular-nums")
      .children(
        h.span.attr("aria-hidden", "true").class("size-1.5 rounded-full bg-blue-hour"),
        `${ballot.votes} voted`,
      );
  }

  return h.span.class("text-xs text-muted-foreground").children("Not started");
};

export const JurorDetailPage = Html.component({
  name: "JurorDetailPage",
  props: JurorDetailPageProps,
  model: JurorDetailPageModel,
  message: JurorDetailPageMessage,
  queries: {
    organization: { query: OrganizationQuery, args: ({ props }) => ({ id: props.organizationId }) },
    competition: { query: CompetitionQuery, args: ({ props }) => ({ id: props.competitionId }) },
    rounds: { query: RoundsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    jurors: { query: JurorsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    votes: { query: JurorVotesQuery, args: ({ props }) => ({ jurorId: props.jurorId }) },
    topics: { query: TopicsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    classes: { query: ClassesQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
    divisions: { query: DivisionsQuery, args: ({ props }) => ({ competitionId: props.competitionId }) },
  },
}).make({
  init: () => ({
    linkUrl: null,
    menuOpen: false,
    dialogOpen: false,
    name: "",
    note: "",
    selectedKeys: [],
    formError: null,
    previewKey: null,
  }),
  update: {
    ClickedCopyLink: ($, { url }) => $.run(copyWithToast(url, "Juror link copied", "Couldn't copy the link.")),
    DismissedLink: ($) => $.evolve({ linkUrl: null }),
    SetMenuOpen: ($, { open }) => $.evolve({ menuOpen: open }),
    ClickedEdit: ($) => {
      const juror = AsyncResult.isSuccess($.queries.jurors)
        ? $.queries.jurors.value.find((entry) => entry.id === $.props.jurorId)
        : undefined;

      if (!juror) {
        return $.model;
      }

      return $.evolve({
        menuOpen: false,
        dialogOpen: true,
        name: juror.name,
        note: juror.note ?? "",
        selectedKeys: juror.ballots.map(optionKey),
        formError: null,
      });
    },
    SetDialogOpen: ($, { open }) => $.evolve({ dialogOpen: open, formError: null }),
    UpdatedName: ($, { value }) => $.evolve({ name: value, formError: null }),
    UpdatedNote: ($, { value }) => $.evolve({ note: value, formError: null }),
    ToggledKey: ($, { key }) => {
      const exists = $.model.selectedKeys.includes(key);

      return $.evolve({
        selectedKeys: exists ? $.model.selectedKeys.filter((item) => item !== key) : [...$.model.selectedKeys, key],
      });
    },
    ToggledGroup: ($, { keys }) => {
      const current = new Set($.model.selectedKeys);
      const allSelected = keys.every((key) => current.has(key));

      if (allSelected) {
        const drop = new Set(keys);

        return $.evolve({ selectedKeys: $.model.selectedKeys.filter((key) => !drop.has(key)) });
      }

      for (const key of keys) {
        current.add(key);
      }

      return $.evolve({ selectedKeys: [...current] });
    },
    SubmittedEdit: ($) => {
      const name = $.model.name.trim();
      const note = $.model.note.trim() || null;

      if (
        !name ||
        !AsyncResult.isSuccess($.queries.rounds) ||
        !AsyncResult.isSuccess($.queries.topics) ||
        !AsyncResult.isSuccess($.queries.classes) ||
        !AsyncResult.isSuccess($.queries.divisions)
      ) {
        return $.model;
      }

      const groups = buildOptionGroups({
        rounds: $.queries.rounds.value,
        topics: $.queries.topics.value,
        classes: $.queries.classes.value,
        divisions: $.queries.divisions.value,
      });

      const optionByKey = new Map(groups.flatMap((group) => group.options.map((opt) => [opt.key, opt.assignment])));

      const assignments = $.model.selectedKeys
        .map((key) => optionByKey.get(key))
        .filter((item): item is JurorAssignment => item !== undefined);

      return $.evolve({ formError: null }).run(
        UpdateJuror.make({
          competitionId: $.props.competitionId,
          jurorId: $.props.jurorId,
          body: { name, note, assignments },
        }).pipe(
          Command.match({
            onSuccess: () => JurorDetailPageMessage.SucceededUpdate(),
            onFailure: (error) => JurorDetailPageMessage.FailedEdit({ error }),
          }),
        ),
      );
    },
    SucceededUpdate: ($) => $.evolve({ dialogOpen: false, formError: null }),
    FailedEdit: ($, { error }) => $.evolve({ formError: errorText(error, {}, "Couldn't save the juror. Try again.") }),
    ClickedRenewLink: ($) =>
      $.evolve({ menuOpen: false }).run(
        RenewJurorLink.make({
          competitionId: $.props.competitionId,
          jurorId: $.props.jurorId,
        }).pipe(
          Command.match({
            onSuccess: ({ token }) => JurorDetailPageMessage.SucceededRenewLink({ token }),
            onFailure: () => JurorDetailPageMessage.FailedRenewLink(),
          }),
        ),
      ),
    SucceededRenewLink: ($, { token }) => $.evolve({ linkUrl: jurorLink(token) }),
    FailedRenewLink: ($) => $.run(toastError("Couldn't renew the juror's link. Try again.")),
    PickedAction: ($, { action }) => {
      if (action === "remove") {
        return $.evolve({ menuOpen: false }).run(
          RevokeJuror.make({
            competitionId: $.props.competitionId,
            jurorId: $.props.jurorId,
          }).pipe(
            Command.match({
              onSuccess: () => JurorDetailPageMessage.SucceededRevoke(),
              onFailure: () => JurorDetailPageMessage.FailedRevoke(),
            }),
          ),
        );
      }

      return $.evolve({ menuOpen: false });
    },
    SucceededRevoke: ($) =>
      $.run(
        AppNavigation.EventJudging.push({
          params: { organizationId: $.props.organizationId, competitionId: $.props.competitionId },
        }).pipe(Command.asNoop),
      ),
    FailedRevoke: ($) => $.run(toastError("Couldn't remove the juror. Try again.")),
    OpenedPreview: ($, { key }) => $.evolve({ previewKey: key }),
    SetPreviewOpen: ($, { open }) => (open ? $.model : $.evolve({ previewKey: null })),
    RetriedQueries: ($) =>
      $.run(
        RefreshJurorPage.make({
          organizationId: $.props.organizationId,
          competitionId: $.props.competitionId,
          jurorId: $.props.jurorId,
        }).pipe(Command.asNoop),
      ),
  },
  view: (h, model) => {
    const { organization, competition, rounds, jurors, votes, topics, classes, divisions } = h.queries;

    if (
      AsyncResult.isFailure(organization) ||
      AsyncResult.isFailure(competition) ||
      AsyncResult.isFailure(rounds) ||
      AsyncResult.isFailure(jurors) ||
      AsyncResult.isFailure(votes) ||
      AsyncResult.isFailure(topics) ||
      AsyncResult.isFailure(classes) ||
      AsyncResult.isFailure(divisions)
    ) {
      return RouteError(h, JurorDetailPageMessage.RetriedQueries());
    }

    if (
      !AsyncResult.isSuccess(organization) ||
      !AsyncResult.isSuccess(competition) ||
      !AsyncResult.isSuccess(rounds) ||
      !AsyncResult.isSuccess(jurors) ||
      !AsyncResult.isSuccess(votes) ||
      !AsyncResult.isSuccess(topics) ||
      !AsyncResult.isSuccess(classes) ||
      !AsyncResult.isSuccess(divisions)
    ) {
      return RoutePending(h);
    }

    const juror = jurors.value.find((entry) => entry.id === h.props.jurorId);

    if (!juror) {
      return RouteNotFound(h);
    }

    const competitionData = competition.value;
    const canWrite = organization.value.permissions.includes("judging:write");
    const roundsData = rounds.value;
    const topicsData = topics.value;
    const classesData = classes.value;
    const divisionsData = divisions.value;
    const votesData = votes.value;
    const saving = h.isRunning(UpdateJuror);
    const renewing = h.isRunning(RenewJurorLink);
    const revoking = h.isRunning(RevokeJuror);
    const nameId = h.id("juror-detail-name");
    const noteId = h.id("juror-detail-note");
    const selectedSet = new Set(model.selectedKeys);

    const optionGroups = buildOptionGroups({
      rounds: roundsData,
      topics: topicsData,
      classes: classesData,
      divisions: divisionsData,
    });

    const selectionSummary = summarizeSelected(model.selectedKeys, optionGroups);

    const roundOrder = new Map(roundsData.map((round, index) => [round.id, index]));

    const sortedBallots = [...juror.ballots].sort(
      (a, b) => (roundOrder.get(a.round_id) ?? 999) - (roundOrder.get(b.round_id) ?? 999),
    );

    const votesByBallot = new Map<string, Array<JurorVoteEntry>>();

    for (const vote of votesData) {
      const list = votesByBallot.get(vote.ballot_id) ?? [];

      list.push(vote);
      votesByBallot.set(vote.ballot_id, list);
    }

    const previewVote = model.previewKey
      ? (votesData.find((vote) => `${vote.ballot_id}:${vote.entry_id}` === model.previewKey) ?? null)
      : null;

    const judgingHref = AppRoute.EventJudging.href({
      params: { organizationId: competitionData.organization_id, competitionId: competitionData.id },
    });

    const description = juror.note ? `${juror.email} · ${juror.note}` : juror.email;

    return h.div.class("flex flex-col gap-5").children(
      h.a
        .attr("href", judgingHref)
        .class("flex w-fit items-center gap-1.5 text-sm text-muted-foreground no-underline hover:text-foreground")
        .children(IconArrowLeft(h, { class: "size-4" }), "Judging"),
      PageHeader(h, {
        title: juror.name,
        description,
        actions: canWrite
          ? [
              UiButton(h, {
                disabled: revoking,
                onClick: JurorDetailPageMessage.ClickedEdit(),
                children: [IconPencil(h, { size: 14 }), "Edit"],
              }),
              UiButton(h, {
                disabled: renewing || revoking,
                pending: renewing,
                onClick: JurorDetailPageMessage.ClickedRenewLink(),
                children: [IconLink(h, { size: 14 }), "New link"],
              }),
              ActionsMenuView(h, {
                key: `juror-detail-menu-${juror.id}`,
                open: model.menuOpen,
                label: `More actions for ${juror.name}`,
                items: [{ value: "remove", label: "Remove juror", destructive: true, disabled: revoking }],
                onOpenChange: (open) => JurorDetailPageMessage.SetMenuOpen({ open }),
                onPick: (action) => JurorDetailPageMessage.PickedAction({ action }),
              }),
            ]
          : undefined,
      }),
      model.linkUrl
        ? Card(h, {
            class: "flex flex-col gap-2.5 bg-page/70 px-4 py-3",
            children: [
              h.div.class("flex items-start justify-between gap-2").children(
                h.p
                  .class("text-xs text-foreground")
                  .children(
                    "New personal link for ",
                    h.span.class("font-medium").children(juror.name),
                    ". Copy or preview it now—this link won't be shown again.",
                  ),
                UiButton(h, {
                  variant: "ghost",
                  "aria-label": "Dismiss link",
                  onClick: JurorDetailPageMessage.DismissedLink(),
                  children: IconX(h, { size: 15 }),
                }),
              ),
              h.div.class("flex flex-wrap items-center gap-2").children(
                UiInput(h, {
                  readOnly: true,
                  "aria-label": "Juror link",
                  value: model.linkUrl,
                  class: "min-w-48 flex-1 font-mono text-xs",
                }),
                UiButton(h, {
                  onClick: JurorDetailPageMessage.ClickedCopyLink({ url: model.linkUrl }),
                  children: [IconCopy(h, { size: 14 }), "Copy"],
                }),
                h.a
                  .attr("href", model.linkUrl)
                  .attr("target", "_blank")
                  .attr("rel", "noopener noreferrer")
                  .attr("data-slot", "button")
                  .class("inline-flex items-center gap-1.5 no-underline")
                  .children(IconExternalLink(h, { size: 14 }), "Open"),
              ),
            ],
          })
        : null,
      sortedBallots.length === 0
        ? Card(h, {
            class: "px-5 py-10 text-center",
            children: [
              h.p.class("text-sm font-medium text-foreground").children("No topics or classes assigned yet"),
              h.p
                .class("mt-1 text-xs text-muted-foreground")
                .children("Use Edit to choose what this juror should judge."),
            ],
          })
        : h.div.class("flex flex-col gap-4").children(
            ...sortedBallots.map((ballot) => {
              const sliceName = ballotSliceName(ballot, {
                topics: topicsData,
                classes: classesData,
                divisions: divisionsData,
              });

              const sliceId = ballotSliceId(ballot);
              const ballotVotes = votesByBallot.get(ballot.id) ?? [];
              const isSeries = ballot.target === "series";

              const resultsHref = AppRoute.EventJudgingRound.href({
                params: {
                  organizationId: competitionData.organization_id,
                  competitionId: competitionData.id,
                  roundId: ballot.round_id,
                },
                search: sliceId ? { slice: sliceId } : {},
              });

              return Card(h, {
                class: "overflow-hidden",
                children: [
                  h.div
                    .class("flex flex-wrap items-center justify-between gap-2 border-b border-border bg-page px-5 py-3")
                    .children(
                      h.div
                        .class("flex flex-wrap items-center gap-3")
                        .children(
                          h.h2.class("text-sm font-semibold text-foreground").children(sliceName),
                          renderBallotStatus(h, ballot),
                        ),
                      h.a
                        .attr("href", resultsHref)
                        .class(
                          "inline-flex items-center gap-1 text-xs font-medium text-muted-foreground no-underline hover:text-foreground",
                        )
                        .children("Combined results", IconChevronRight(h, { size: 13 })),
                    ),
                  ballotVotes.length === 0
                    ? h.p
                        .class("px-5 py-6 text-xs text-muted-foreground")
                        .children("No votes recorded on this category yet.")
                    : !isSeries
                      ? h.div.class("grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3").children(
                          ...ballotVotes.map((vote) => {
                            const key = `${vote.ballot_id}:${vote.entry_id}`;
                            const isRating = vote.method === "rating";

                            const authorName = fullName({
                              first_name: vote.participant_first_name,
                              last_name: vote.participant_last_name,
                            });

                            const participantHref = AppRoute.EventParticipant.href({
                              params: {
                                organizationId: competitionData.organization_id,
                                competitionId: competitionData.id,
                                participantId: vote.participant_id,
                              },
                            });

                            return h.article
                              .key(key)
                              .class(
                                vote.favorite
                                  ? "group flex flex-col overflow-hidden rounded-xl border border-golden-hour/50 bg-card transition-colors hover:border-golden-hour"
                                  : "group flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-foreground/25",
                              )
                              .children(
                                h.button
                                  .attr("type", "button")
                                  .attr("aria-label", `Preview photo by ${authorName}`)
                                  .class("relative aspect-[4/3] w-full cursor-pointer overflow-hidden bg-muted")
                                  .on("click", JurorDetailPageMessage.OpenedPreview({ key }))
                                  .children(
                                    vote.submission_id
                                      ? h.img
                                          .attrs({
                                            src: voteCardUrl(vote.submission_id),
                                            alt: authorName,
                                            loading: "lazy",
                                          })
                                          .class(
                                            "size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]",
                                          )
                                      : null,
                                    vote.favorite
                                      ? h.span
                                          .class(
                                            "absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs",
                                          )
                                          .children(
                                            IconCrownFilled(h, { size: 11, class: "text-golden-hour" }),
                                            "Favorite",
                                          )
                                      : null,
                                  ),
                                h.div
                                  .class("flex flex-col gap-1.5 p-3")
                                  .children(
                                    h.div
                                      .class("flex items-center justify-between gap-2")
                                      .children(
                                        h.a
                                          .attr("href", participantHref)
                                          .class(
                                            "truncate text-sm font-medium text-foreground no-underline hover:underline",
                                          )
                                          .children(authorName),
                                        h.span
                                          .class("shrink-0 font-mono text-xs text-muted-foreground tabular-nums")
                                          .children(isRating ? `Rated ${vote.value}` : "Picked"),
                                      ),
                                    vote.note
                                      ? h.p
                                          .class("rounded-md bg-page px-2.5 py-1.5 text-xs text-muted-foreground")
                                          .children(vote.note)
                                      : null,
                                  ),
                              );
                          }),
                        )
                      : h.table.class("w-full text-sm").children(
                          h.tbody.children(
                            ...ballotVotes.map((vote) => {
                              const key = `${vote.ballot_id}:${vote.entry_id}`;
                              const isRating = vote.method === "rating";

                              const participantHref = AppRoute.EventParticipant.href({
                                params: {
                                  organizationId: competitionData.organization_id,
                                  competitionId: competitionData.id,
                                  participantId: vote.participant_id,
                                },
                              });

                              return h.tr
                                .key(key)
                                .class("border-b border-border transition-colors last:border-0 hover:bg-page/60")
                                .children(
                                  h.td.class("py-3 pr-3 pl-5").children(
                                    h.div.class("flex flex-col gap-0.5").children(
                                      h.a
                                        .attr("href", participantHref)
                                        .class("w-fit font-medium text-foreground no-underline hover:underline")
                                        .children(
                                          fullName({
                                            first_name: vote.participant_first_name,
                                            last_name: vote.participant_last_name,
                                          }),
                                        ),
                                      vote.note ? h.p.class("text-xs text-muted-foreground").children(vote.note) : null,
                                    ),
                                  ),
                                  h.td
                                    .class("py-2.5 pr-5 pl-3 text-end")
                                    .children(
                                      h.div
                                        .class("inline-flex items-center justify-end gap-2")
                                        .children(
                                          vote.favorite
                                            ? h.span
                                                .class(
                                                  "inline-flex items-center gap-1 rounded-full bg-golden-hour/12 px-2 py-0.5 text-[11px] font-medium text-golden-hour-ink",
                                                )
                                                .children(
                                                  IconCrownFilled(h, { size: 11, class: "text-golden-hour" }),
                                                  "Favorite",
                                                )
                                            : null,
                                          h.span
                                            .class("font-mono text-xs text-muted-foreground tabular-nums")
                                            .children(isRating ? `Rated ${vote.value}` : "Picked"),
                                        ),
                                    ),
                                );
                            }),
                          ),
                        ),
                ],
              }).key(ballot.id);
            }),
          ),
      FormDialogView(h, {
        key: "juror-detail-edit-dialog",
        open: model.dialogOpen,
        onOpenChange: (open) => JurorDetailPageMessage.SetDialogOpen({ open }),
        title: "Edit juror",
        description: "Changes take effect immediately without changing the juror's link.",
        class: "max-w-lg",
        children: h.form
          .class("flex flex-col gap-5")
          .on("submit", JurorDetailPageMessage.SubmittedEdit())
          .children(
            UiField(h, {
              id: nameId,
              label: "Name",
              children: UiInput(h, {
                id: nameId,
                autofocus: true,
                required: true,
                maxLength: 100,
                value: model.name,
                onInput: (value) => JurorDetailPageMessage.UpdatedName({ value }),
              }),
            }),
            UiField(h, {
              id: noteId,
              label: "Note (optional)",
              children: UiInput(h, {
                id: noteId,
                maxLength: 500,
                placeholder: "Instructions or context shown to this juror",
                value: model.note,
                onInput: (value) => JurorDetailPageMessage.UpdatedNote({ value }),
              }),
            }),
            optionGroups.length > 0
              ? h.div.class("flex flex-col gap-3").children(
                  h.span.class("text-sm font-medium").children("What should they judge?"),
                  ...optionGroups.map((group) => {
                    const groupKeys = group.options.map((option) => option.key);
                    const allChecked = groupKeys.length > 0 && groupKeys.every((key) => selectedSet.has(key));

                    return h.div
                      .key(group.round.id)
                      .class("flex flex-col gap-2 rounded-xl border border-border bg-page/60 p-3")
                      .children(
                        h.div.class("flex items-center justify-between gap-2").children(
                          h.span.class("text-xs font-medium text-muted-foreground").children(group.round.name),
                          group.options.length > 1
                            ? h.button
                                .attr("type", "button")
                                .class("text-xs font-medium text-foreground underline underline-offset-2")
                                .on("click", JurorDetailPageMessage.ToggledGroup({ keys: groupKeys }))
                                .children(allChecked ? "Clear all" : "Select all")
                            : null,
                        ),
                        h.div.class("flex flex-wrap gap-1.5").children(
                          ...group.options.map((option) => {
                            const checked = selectedSet.has(option.key);

                            return h.button
                              .key(option.key)
                              .attr("type", "button")
                              .attr("aria-pressed", checked ? "true" : "false")
                              .class(
                                checked
                                  ? "inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-1 text-xs font-medium text-background"
                                  : "inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs text-foreground hover:bg-muted/50",
                              )
                              .on("click", JurorDetailPageMessage.ToggledKey({ key: option.key }))
                              .children(checked ? IconCheck(h, { size: 12 }) : null, option.label);
                          }),
                        ),
                      );
                  }),
                )
              : null,
            FormError(h, model.formError),
            h.div.class("flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4").children(
              h.span.class("font-mono text-xs text-muted-foreground").children(selectionSummary),
              UiButton(h, {
                type: "submit",
                variant: "solid",
                disabled: saving || !model.name.trim(),
                pending: saving,
                children: "Save changes",
              }),
            ),
          ),
      }),
      FormDialogView(h, {
        key: "juror-vote-preview-dialog",
        open: previewVote !== null,
        onOpenChange: (open) => JurorDetailPageMessage.SetPreviewOpen({ open }),
        title: previewVote
          ? fullName({
              first_name: previewVote.participant_first_name,
              last_name: previewVote.participant_last_name,
            })
          : "Photo preview",
        description: previewVote
          ? `${juror.name} · ${previewVote.method === "rating" ? `Rated ${previewVote.value}` : "Picked"}${previewVote.favorite ? " · Favorite" : ""}`
          : undefined,
        class: "max-w-2xl",
        children: previewVote
          ? h.div.class("flex flex-col gap-3").children(
              previewVote.submission_id
                ? h.div.class("overflow-hidden rounded-lg border border-border bg-muted").children(
                    h.img
                      .attrs({
                        src: voteFullUrl(previewVote.submission_id),
                        alt: fullName({
                          first_name: previewVote.participant_first_name,
                          last_name: previewVote.participant_last_name,
                        }),
                      })
                      .class("max-h-[58vh] w-full object-cover"),
                  )
                : null,
              previewVote.note ? h.p.class("text-sm text-muted-foreground").children(previewVote.note) : null,
            )
          : null,
      }),
    );
  },
});
