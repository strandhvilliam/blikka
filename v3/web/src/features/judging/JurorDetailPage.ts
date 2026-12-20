import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { ClassesQuery } from "@/api/classes.ts";
import { errorText, trustedJson } from "@/api/client.ts";
import { CompetitionQuery } from "@/api/competitions.ts";
import {
  type Juror,
  jurorLink,
  JurorsQuery,
  type JurorVoteEntry,
  JurorVotesQuery,
  RenewJurorLink,
  RevokeJuror,
} from "@/api/jurors.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { RoundsQuery } from "@/api/rounds.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import {
  IconArrowLeft,
  IconCheck,
  IconChevronRight,
  IconCopy,
  IconCrownFilled,
  IconPencil,
  IconPhoto,
  IconTrash,
} from "@/components/icons.ts";
import { RoundStateBadge } from "@/components/RoundStateBadge.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { copyWithToast, toastError } from "@/components/ui/toast.ts";
import { formatRelative } from "@/lib/format.ts";
import { fullName } from "@/lib/names.ts";
import { NowShared } from "@/lib/now.ts";
import { formatReference } from "@/lib/reference.ts";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";
import { InviteJurorDialog, type JurorDialogMode } from "./InviteJurorDialog.ts";

const JurorDetailModel = Schema.Struct({
  editDialog: trustedJson<JurorDialogMode>(),
  confirmRevoke: Schema.Boolean,
  revokeError: Schema.NullOr(Schema.String),
});

const JurorDetailMessage = UiSchema.TaggedEnum({
  OpenEdit: { juror: trustedJson<Juror>() },
  CloseEdit: {},
  RenewLink: {},
  RenewSucceeded: { name: Schema.String, email: Schema.NullOr(Schema.String), token: Schema.String },
  RenewFailed: { message: Schema.String },
  AskRevoke: {},
  SetRevokeOpen: { open: Schema.Boolean },
  ConfirmRevoke: {},
  RevokeSucceeded: {},
  RevokeFailed: { message: Schema.String },
});

export const JurorDetailPage = Html.component({
  name: "JurorDetailPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    orgSlug: Schema.String,
    competitionId: Schema.String,
    eventSlug: Schema.String,
    jurorId: Schema.String,
  }),
  model: JurorDetailModel,
  message: JurorDetailMessage,
  reads: { now: NowShared },
  queries: {
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
    competition: {
      query: CompetitionQuery,
      args: ({ props }) => ({ id: props.competitionId }),
    },
    jurors: {
      query: JurorsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    rounds: {
      query: RoundsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    votes: {
      query: JurorVotesQuery,
      args: ({ props }) => ({ jurorId: props.jurorId }),
    },
    topics: {
      query: TopicsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    classes: {
      query: ClassesQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
  },
}).make({
  init: () => ({
    editDialog: { kind: "closed" },
    confirmRevoke: false,
    revokeError: null,
  }),
  head: ({ queries, props }) => {
    const juror = AsyncResult.isSuccess(queries.jurors)
      ? queries.jurors.value.find((item) => item.id === props.jurorId)
      : undefined;

    return [Head.title(juror ? `${juror.name} · Judges · Blikka` : "Judge · Blikka")];
  },
  update: {
    OpenEdit: ($, { juror }) => $.evolve({ editDialog: { kind: "edit", juror } }),
    CloseEdit: ($) => $.evolve({ editDialog: { kind: "closed" } }),
    RenewLink: ($) =>
      $.run(
        RenewJurorLink.make({ competitionId: $.props.competitionId, jurorId: $.props.jurorId }).pipe(
          Command.match({
            onSuccess: ({ juror, token }) =>
              JurorDetailMessage.RenewSucceeded({ name: juror.name, email: juror.email, token }),
            onFailure: (cause) =>
              JurorDetailMessage.RenewFailed({
                message: errorText(cause, {}, "Could not generate a new link."),
              }),
          }),
        ),
      ),
    RenewSucceeded: ($, { name, email, token }) =>
      $.run(
        copyWithToast(
          jurorLink(token),
          email ? `New link emailed to ${email} & copied` : `New link for ${name} copied`,
        ),
      ),
    RenewFailed: ($, { message }) => $.run(toastError(message)),
    AskRevoke: ($) => $.evolve({ confirmRevoke: true, revokeError: null }),
    SetRevokeOpen: ($, { open }) => (open ? $.model : $.evolve({ confirmRevoke: false, revokeError: null })),
    ConfirmRevoke: ($) =>
      $.evolve({ revokeError: null }).run(
        RevokeJuror.make({ competitionId: $.props.competitionId, jurorId: $.props.jurorId }).pipe(
          Command.match({
            onSuccess: () => JurorDetailMessage.RevokeSucceeded(),
            onFailure: (cause) =>
              JurorDetailMessage.RevokeFailed({
                message: errorText(cause, {}, "Could not remove judge."),
              }),
          }),
        ),
      ),
    RevokeSucceeded: ($) =>
      $.evolve({ confirmRevoke: false }).run(
        AppNavigation.EventJudging.push({
          params: { orgSlug: $.props.orgSlug, eventSlug: $.props.eventSlug },
        }).pipe(Command.asNoop),
      ),
    RevokeFailed: ($, { message }) => $.evolve({ revokeError: message }),
  },
  view: (h, model) => {
    const core = AsyncResult.all({
      organization: h.queries.organization,
      competition: h.queries.competition,
      jurors: h.queries.jurors,
      rounds: h.queries.rounds,
    });

    return AsyncResult.match(core, {
      onInitial: () => RoutePending(h),
      onFailure: () => RouteError(h),
      onSuccess: ({ value: { organization, competition, jurors, rounds } }) => {
        const juror = jurors.find((item) => item.id === h.props.jurorId);

        if (!juror) {
          return RouteNotFound(h);
        }

        const topics = AsyncResult.isSuccess(h.queries.topics) ? h.queries.topics.value : [];
        const classes = AsyncResult.isSuccess(h.queries.classes) ? h.queries.classes.value : [];
        const votes = AsyncResult.isSuccess(h.queries.votes) ? h.queries.votes.value : [];
        const canWrite = organization.permissions.includes("judging:write");
        const now = new Date(h.reads.now);

        const votesByRound = new Map<string, Array<JurorVoteEntry>>();

        for (const vote of votes) {
          const list = votesByRound.get(vote.round_id) ?? [];
          list.push(vote);
          votesByRound.set(vote.round_id, list);
        }

        const backHref = AppRoute.EventJudging.href({
          params: { orgSlug: h.props.orgSlug, eventSlug: h.props.eventSlug },
        });

        return h.div.class("mx-auto flex w-full max-w-5xl flex-col gap-6").children(
          h.div.class("flex flex-col gap-3").children(
            h.a
              .attr("href", backHref)
              .class(
                "inline-flex w-fit items-center gap-1.5 text-xs font-medium text-muted-foreground no-underline hover:text-foreground",
              )
              .children(IconArrowLeft(h, { size: 14 }), "All judges"),
            h.div.class("flex flex-wrap items-start justify-between gap-4").children(
              h.div
                .class("flex flex-col gap-1")
                .children(
                  h.h1.class("text-[1.375rem] leading-7 font-semibold tracking-[-0.02em]").children(juror.name),
                  h.p
                    .class("text-sm text-muted-foreground")
                    .children(
                      `${juror.email ?? "Link only"} · ${
                        juror.last_seen_at ? `Active ${formatRelative(juror.last_seen_at, now)}` : "Link not opened yet"
                      }`,
                    ),
                ),
              canWrite
                ? h.div.class("flex flex-wrap items-center gap-2").children(
                    UiButton(h, {
                      variant: "outline",
                      class: "h-8 gap-1.5 px-3 text-xs",
                      onClick: JurorDetailMessage.OpenEdit({ juror }),
                      children: [IconPencil(h, { size: 13 }), "Edit & assign"],
                    }),
                    UiButton(h, {
                      variant: "outline",
                      class: "h-8 gap-1.5 px-3 text-xs",
                      pending: h.isRunning(RenewJurorLink),
                      onClick: JurorDetailMessage.RenewLink(),
                      children: [IconCopy(h, { size: 13 }), "New link"],
                    }),
                    UiButton(h, {
                      variant: "ghost",
                      class: "h-8 gap-1.5 px-2.5 text-xs text-destructive hover:bg-destructive/10",
                      onClick: JurorDetailMessage.AskRevoke(),
                      children: [IconTrash(h, { size: 13 }), "Remove"],
                    }),
                  )
                : null,
            ),
          ),
          h.section.class("flex flex-col gap-3").children(
            h.h2.class("text-sm font-semibold").children("Assigned rounds"),
            juror.rounds.length === 0
              ? h.div
                  .class("rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground")
                  .children("Not assigned to any rounds yet.")
              : h.div.class("flex flex-col gap-4").children(
                  ...juror.rounds.map((assigned) => {
                    const roundVotes = votesByRound.get(assigned.round_id) ?? [];

                    const roundHref = AppRoute.EventJudgingRound.href({
                      params: {
                        orgSlug: h.props.orgSlug,
                        eventSlug: h.props.eventSlug,
                        roundId: assigned.round_id,
                      },
                    });

                    return h.div
                      .key(assigned.round_id)
                      .class("flex flex-col overflow-hidden rounded-2xl border border-border bg-card")
                      .children(
                        h.div
                          .class("flex items-center justify-between gap-3 border-b border-border px-4 py-3")
                          .children(
                            h.div
                              .class("flex flex-wrap items-center gap-2")
                              .children(
                                h.a
                                  .attr("href", roundHref)
                                  .class("text-sm font-semibold text-foreground no-underline hover:underline")
                                  .children(assigned.round_name),
                                RoundStateBadge(h, assigned, h.reads.now),
                                assigned.submitted_at
                                  ? h.span
                                      .class(
                                        "inline-flex items-center gap-1 rounded-full bg-leaf/15 px-2 py-0.5 text-[11px] font-medium",
                                      )
                                      .children(IconCheck(h, { size: 11, class: "text-leaf" }), "Submitted")
                                  : h.span
                                      .class("text-xs text-muted-foreground")
                                      .children(`${assigned.votes}/${assigned.shortlist_size} picked`),
                              ),
                            h.a
                              .attr("href", roundHref)
                              .class(
                                "inline-flex items-center gap-1 text-xs font-medium text-muted-foreground no-underline hover:text-foreground",
                              )
                              .children("Open round", IconChevronRight(h, { size: 13 })),
                          ),
                        roundVotes.length === 0
                          ? h.p.class("px-4 py-4 text-xs text-muted-foreground").children("No picks recorded yet.")
                          : h.div.class("divide-y divide-border").children(
                              ...roundVotes.map((vote) => {
                                const photographer = fullName({
                                  first_name: vote.participant_first_name,
                                  last_name: vote.participant_last_name,
                                });

                                const ref = formatReference(competition, vote.participant_reference);

                                return h.div
                                  .key(vote.entry_id)
                                  .class("flex items-center gap-3 px-4 py-2.5")
                                  .children(
                                    vote.thumb_url
                                      ? h.img
                                          .attr("src", vote.thumb_url)
                                          .attr("alt", photographer)
                                          .attr("loading", "lazy")
                                          .class(
                                            "size-11 shrink-0 rounded-lg bg-muted object-cover ring-1 ring-foreground/10",
                                          )
                                      : h.div
                                          .class(
                                            "flex size-11 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground/50 ring-1 ring-foreground/10",
                                          )
                                          .children(IconPhoto(h, { size: 16 })),
                                    h.div
                                      .class("flex min-w-0 flex-1 flex-col gap-0.5")
                                      .children(
                                        h.div
                                          .class("flex flex-wrap items-center gap-2")
                                          .children(
                                            vote.rank !== null
                                              ? h.span
                                                  .class(
                                                    "inline-flex items-center gap-1 font-mono text-xs font-semibold",
                                                  )
                                                  .children(
                                                    vote.rank === 1
                                                      ? IconCrownFilled(h, { size: 12, class: "text-amber-500" })
                                                      : null,
                                                    `#${vote.rank}`,
                                                  )
                                              : null,
                                            h.span.class("truncate text-sm font-medium").children(photographer),
                                            h.span
                                              .class("font-mono text-xs text-muted-foreground tabular-nums")
                                              .children(`#${ref}`),
                                          ),
                                        vote.note
                                          ? h.p.class("text-xs text-muted-foreground").children(`“${vote.note}”`)
                                          : null,
                                      ),
                                  );
                              }),
                            ),
                      );
                  }),
                ),
          ),
          InviteJurorDialog(h, {
            key: "juror-detail-edit-dialog",
            props: {
              competitionId: h.props.competitionId,
              mode: model.editDialog,
              rounds,
              topics,
              classes,
            },
            onEmit: {
              Closed: () => JurorDetailMessage.CloseEdit(),
              Saved: () => undefined,
            },
          }),
          ConfirmDialogView(h, {
            key: "juror-detail-revoke-confirm",
            open: model.confirmRevoke,
            title: `Remove ${juror.name}?`,
            description: "Their judging link will stop working immediately and they will be removed from all rounds.",
            action: "Remove judge",
            pending: h.isRunning(RevokeJuror),
            error: model.revokeError,
            onOpenChange: (open) => JurorDetailMessage.SetRevokeOpen({ open }),
            onConfirm: JurorDetailMessage.ConfirmRevoke(),
          }),
        );
      },
    });
  },
});
