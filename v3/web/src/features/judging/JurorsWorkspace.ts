import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type { Class } from "@/api/classes.ts";
import { ApiError, errorText, trustedJson } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import {
  InviteJuror,
  type Juror,
  type JurorAssignment,
  type JurorBallot,
  jurorLink,
  RenewJurorLink,
  RevokeJuror,
  UpdateJuror,
} from "@/api/jurors.ts";
import type { Round } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { ActionsMenuView } from "@/components/ActionsMenu.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import {
  IconCheck,
  IconChevronRight,
  IconCircleCheckFilled,
  IconCopy,
  IconExternalLink,
  IconPlus,
  IconUsers,
  IconX,
} from "@/components/icons.ts";
import { UiButton, UiField, UiInput } from "@/components/ui/kit.ts";
import { copyWithToast, toastError } from "@/components/ui/toast.ts";
import { AppRoute } from "@/routes/routes.ts";
import { jurorInitials } from "./coverage.logic.ts";
import { ballotSliceName, buildOptionGroups, optionKey, summarizeSelected } from "./jurors.logic.ts";
import { ProgressRing } from "./RoundCard.ts";

const AssignRequestSchema = Schema.Struct({
  token: Schema.Number,
  assignmentKey: Schema.String,
});

const JurorsWorkspaceProps = Schema.Struct({
  organizationId: Schema.String,
  competition: trustedJson<Competition>(),
  rounds: trustedJson<ReadonlyArray<Round>>(),
  jurors: trustedJson<ReadonlyArray<Juror>>(),
  topics: trustedJson<ReadonlyArray<Topic>>(),
  classes: trustedJson<ReadonlyArray<Class>>(),
  divisions: trustedJson<ReadonlyArray<Division>>(),
  canWrite: Schema.Boolean,
  assignRequest: Schema.optionalKey(Schema.NullOr(AssignRequestSchema)),
});

const JurorsWorkspaceModel = Schema.Struct({
  link: Schema.NullOr(Schema.Struct({ jurorId: Schema.String, name: Schema.String, url: Schema.String })),
  openMenuJurorId: Schema.NullOr(Schema.String),
  pendingJurorId: Schema.NullOr(Schema.String),
  dialogOpen: Schema.Boolean,
  editingJurorId: Schema.NullOr(Schema.String),
  name: Schema.String,
  email: Schema.String,
  note: Schema.String,
  selectedKeys: Schema.Array(Schema.String),
  formError: Schema.NullOr(Schema.String),
});

const JurorsWorkspaceMessage = UiSchema.TaggedEnum({
  ClickedCopyLink: { url: Schema.String },
  DismissedLink: {},
  SetMenuOpen: { jurorId: Schema.String, open: Schema.Boolean },
  PickedJurorAction: { juror: trustedJson<Juror>(), action: Schema.String },
  OpenedInviteDialog: { presetKey: Schema.optionalKey(Schema.String) },
  SetDialogOpen: { open: Schema.Boolean },
  UpdatedName: { value: Schema.String },
  UpdatedEmail: { value: Schema.String },
  UpdatedNote: { value: Schema.String },
  ToggledKey: { key: Schema.String },
  ToggledGroup: { keys: Schema.Array(Schema.String) },
  SubmittedDialog: {},
  SucceededInvite: { jurorId: Schema.String, name: Schema.String, token: Schema.String },
  SucceededUpdate: {},
  FailedDialog: { error: ApiError },
  SucceededRenewLink: { jurorId: Schema.String, jurorName: Schema.String, token: Schema.String },
  FailedRenewLink: {},
  SucceededRevokeJuror: { jurorId: Schema.String },
  FailedRevokeJuror: {},
});

const defaultSelectedKeys = (props: typeof JurorsWorkspaceProps.Type): Array<string> =>
  buildOptionGroups(props).flatMap((group) => group.options.map((option) => option.key));

const sortBallotsByRoundOrder = (
  ballots: ReadonlyArray<JurorBallot>,
  rounds: ReadonlyArray<Round>,
): ReadonlyArray<JurorBallot> => {
  const order = new Map(rounds.map((round, index) => [round.id, index]));

  return [...ballots].sort((a, b) => (order.get(a.round_id) ?? 999) - (order.get(b.round_id) ?? 999));
};

const renderInlineBallotItem = <M>(
  h: Html.H<M>,
  ballot: JurorBallot,
  names: {
    readonly topics: ReadonlyArray<Topic>;
    readonly classes: ReadonlyArray<Class>;
    readonly divisions: ReadonlyArray<Division>;
  },
) => {
  const slice = ballotSliceName(ballot, names);

  if (ballot.submitted_at !== null) {
    return h.span
      .key(ballot.id)
      .class("inline-flex items-center gap-1 text-xs text-muted-foreground")
      .children(IconCheck(h, { size: 12, stroke: 2.6, class: "shrink-0 text-leaf" }), h.span.children(slice));
  }

  if (ballot.votes > 0) {
    return h.span
      .key(ballot.id)
      .class("inline-flex items-center gap-1.5 text-xs font-medium text-foreground tabular-nums")
      .children(
        h.span.attr("aria-hidden", "true").class("size-1.5 shrink-0 rounded-full bg-blue-hour"),
        h.span.children(slice),
        h.span.class("text-blue-hour-ink").children(String(ballot.votes)),
      );
  }

  return h.span
    .key(ballot.id)
    .class("inline-flex items-center gap-1.5 text-xs text-muted-foreground/80")
    .children(
      h.span.attr("aria-hidden", "true").class("size-1.5 shrink-0 rounded-full border border-muted-foreground/50"),
      h.span.children(slice),
    );
};

const renderBallotStatusIcon = <M>(h: Html.H<M>, ballot: JurorBallot) => {
  if (ballot.submitted_at !== null) {
    return IconCircleCheckFilled(h, { size: 14, class: "shrink-0 text-leaf" });
  }

  if (ballot.votes > 0) {
    return h.span
      .attr("aria-hidden", "true")
      .class("flex size-3.5 shrink-0 items-center justify-center rounded-full bg-blue-hour/15")
      .children(h.span.class("size-1.5 rounded-full bg-blue-hour"));
  }

  return h.span.attr("aria-hidden", "true").class("size-3.5 shrink-0 rounded-full border border-muted-foreground/45");
};

const ballotStatusLabel = (ballot: JurorBallot) => {
  if (ballot.submitted_at !== null) {
    return { text: "Submitted", toneClass: "text-leaf-ink" };
  }

  if (ballot.votes > 0) {
    return { text: `${ballot.votes} voted`, toneClass: "font-medium text-blue-hour-ink" };
  }

  return { text: "Not started", toneClass: "text-muted-foreground" };
};

export const JurorsWorkspace = Html.component({
  name: "JurorsWorkspace",
  props: JurorsWorkspaceProps,
  model: JurorsWorkspaceModel,
  message: JurorsWorkspaceMessage,
}).make({
  init: () => ({
    link: null,
    openMenuJurorId: null,
    pendingJurorId: null,
    dialogOpen: false,
    editingJurorId: null,
    name: "",
    email: "",
    note: "",
    selectedKeys: [],
    formError: null,
  }),
  onPropsChange: (props, previous) => {
    if (props.assignRequest && props.assignRequest.token !== previous.assignRequest?.token) {
      return JurorsWorkspaceMessage.OpenedInviteDialog({ presetKey: props.assignRequest.assignmentKey });
    }

    return undefined;
  },
  update: {
    ClickedCopyLink: ($, { url }) => $.run(copyWithToast(url, "Juror link copied", "Couldn't copy the link.")),
    DismissedLink: ($) => $.evolve({ link: null }),
    SetMenuOpen: ($, { jurorId, open }) =>
      $.evolve({
        openMenuJurorId: open ? jurorId : $.model.openMenuJurorId === jurorId ? null : $.model.openMenuJurorId,
      }),
    PickedJurorAction: ($, { juror, action }) => {
      if (action === "edit") {
        return $.evolve({
          openMenuJurorId: null,
          dialogOpen: true,
          editingJurorId: juror.id,
          name: juror.name,
          email: juror.email,
          note: juror.note ?? "",
          selectedKeys: juror.ballots.map(optionKey),
          formError: null,
        });
      }

      if (action === "renew") {
        return $.evolve({ openMenuJurorId: null, pendingJurorId: juror.id }).run(
          RenewJurorLink.make({
            competitionId: $.props.competition.id,
            jurorId: juror.id,
          }).pipe(
            Command.match({
              onSuccess: ({ token }) =>
                JurorsWorkspaceMessage.SucceededRenewLink({ jurorId: juror.id, jurorName: juror.name, token }),
              onFailure: () => JurorsWorkspaceMessage.FailedRenewLink(),
            }),
          ),
        );
      }

      if (action === "remove") {
        return $.evolve({ openMenuJurorId: null, pendingJurorId: juror.id }).run(
          RevokeJuror.make({
            competitionId: $.props.competition.id,
            jurorId: juror.id,
          }).pipe(
            Command.match({
              onSuccess: () => JurorsWorkspaceMessage.SucceededRevokeJuror({ jurorId: juror.id }),
              onFailure: () => JurorsWorkspaceMessage.FailedRevokeJuror(),
            }),
          ),
        );
      }

      return $.evolve({ openMenuJurorId: null });
    },
    OpenedInviteDialog: ($, { presetKey }) =>
      $.evolve({
        dialogOpen: true,
        editingJurorId: null,
        name: "",
        email: "",
        note: "",
        selectedKeys: presetKey ? [presetKey] : defaultSelectedKeys($.props),
        formError: null,
      }),
    SetDialogOpen: ($, { open }) => $.evolve({ dialogOpen: open, formError: null }),
    UpdatedName: ($, { value }) => $.evolve({ name: value, formError: null }),
    UpdatedEmail: ($, { value }) => $.evolve({ email: value, formError: null }),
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
    SubmittedDialog: ($) => {
      const name = $.model.name.trim();
      const email = $.model.email.trim();
      const note = $.model.note.trim() || null;

      if (!name || (!$.model.editingJurorId && !email)) {
        return $.model;
      }

      const groups = buildOptionGroups($.props);
      const optionByKey = new Map(groups.flatMap((group) => group.options.map((opt) => [opt.key, opt.assignment])));

      const assignments = $.model.selectedKeys
        .map((key) => optionByKey.get(key))
        .filter((item): item is JurorAssignment => item !== undefined);

      if ($.model.editingJurorId) {
        return $.evolve({ formError: null }).run(
          UpdateJuror.make({
            competitionId: $.props.competition.id,
            jurorId: $.model.editingJurorId,
            body: { name, note, assignments },
          }).pipe(
            Command.match({
              onSuccess: () => JurorsWorkspaceMessage.SucceededUpdate(),
              onFailure: (error) => JurorsWorkspaceMessage.FailedDialog({ error }),
            }),
          ),
        );
      }

      return $.evolve({ formError: null }).run(
        InviteJuror.make({
          competitionId: $.props.competition.id,
          body: { name, email, note, assignments },
        }).pipe(
          Command.match({
            onSuccess: ({ juror, token }) =>
              JurorsWorkspaceMessage.SucceededInvite({ jurorId: juror.id, name: juror.name, token }),
            onFailure: (error) => JurorsWorkspaceMessage.FailedDialog({ error }),
          }),
        ),
      );
    },
    SucceededInvite: ($, { jurorId, name, token }) =>
      $.evolve({
        dialogOpen: false,
        editingJurorId: null,
        link: { jurorId, name, url: jurorLink(token) },
        name: "",
        email: "",
        note: "",
        selectedKeys: [],
        formError: null,
      }),
    SucceededUpdate: ($) =>
      $.evolve({
        dialogOpen: false,
        editingJurorId: null,
        formError: null,
      }),
    FailedDialog: ($, { error }) =>
      $.evolve({
        formError: errorText(
          error,
          { JurorAlreadyInvited: "That email is already on this event's jury." },
          "Couldn't save the juror. Try again.",
        ),
      }),
    SucceededRenewLink: ($, { jurorId, jurorName, token }) =>
      $.evolve({ pendingJurorId: null, link: { jurorId, name: jurorName, url: jurorLink(token) } }),
    FailedRenewLink: ($) =>
      $.evolve({ pendingJurorId: null }).run(toastError("Couldn't renew the juror's link. Try again.")),
    SucceededRevokeJuror: ($, { jurorId }) =>
      $.evolve({
        pendingJurorId: null,
        link: $.model.link?.jurorId === jurorId ? null : $.model.link,
      }),
    FailedRevokeJuror: ($) =>
      $.evolve({ pendingJurorId: null }).run(toastError("Couldn't remove the juror. Try again.")),
  },
  view: (h, model) => {
    const { organizationId, competition, rounds, jurors, topics, classes, divisions, canWrite } = h.props;
    const optionGroups = buildOptionGroups(h.props);
    const hasJuryRounds = optionGroups.length > 0;
    const saving = h.isRunning(InviteJuror) || h.isRunning(UpdateJuror);
    const nameId = h.id("workspace-juror-name");
    const emailId = h.id("workspace-juror-email");
    const noteId = h.id("workspace-juror-note");
    const selectedSet = new Set(model.selectedKeys);
    const isEditing = model.editingJurorId !== null;
    const selectionSummary = summarizeSelected(model.selectedKeys, optionGroups);

    const dialog = FormDialogView(h, {
      key: "workspace-juror-dialog",
      open: model.dialogOpen,
      onOpenChange: (open) => JurorsWorkspaceMessage.SetDialogOpen({ open }),
      title: isEditing ? "Edit juror" : "Add juror",
      description: isEditing
        ? "Changes take effect immediately without changing the juror's link."
        : "One link gives this juror access to all selected topics and series.",
      class: "max-w-lg",
      children: h.form
        .class("flex flex-col gap-5")
        .on("submit", JurorsWorkspaceMessage.SubmittedDialog())
        .children(
          UiField(h, {
            id: nameId,
            label: "Name",
            children: UiInput(h, {
              id: nameId,
              autofocus: true,
              required: true,
              maxLength: 100,
              placeholder: "Jane Smith",
              value: model.name,
              onInput: (value) => JurorsWorkspaceMessage.UpdatedName({ value }),
            }),
          }),
          !isEditing
            ? UiField(h, {
                id: emailId,
                label: "Email",
                children: UiInput(h, {
                  id: emailId,
                  type: "email",
                  required: true,
                  maxLength: 254,
                  autocomplete: "off",
                  placeholder: "jane@example.com",
                  value: model.email,
                  onInput: (value) => JurorsWorkspaceMessage.UpdatedEmail({ value }),
                }),
              })
            : null,
          UiField(h, {
            id: noteId,
            label: "Note (optional)",
            children: UiInput(h, {
              id: noteId,
              maxLength: 500,
              placeholder: "Instructions or context shown to this juror",
              value: model.note,
              onInput: (value) => JurorsWorkspaceMessage.UpdatedNote({ value }),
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
                              .on("click", JurorsWorkspaceMessage.ToggledGroup({ keys: groupKeys }))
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
                            .on("click", JurorsWorkspaceMessage.ToggledKey({ key: option.key }))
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
              disabled: saving || !model.name.trim() || (!isEditing && !model.email.trim()),
              pending: saving,
              children: isEditing ? "Save changes" : "Add juror",
            }),
          ),
        ),
    });

    if (jurors.length === 0) {
      return h.div.class("flex flex-col gap-3").children(
        h.div
          .class("flex flex-wrap items-center justify-between gap-2")
          .children(
            h.h2.class("text-[1.375rem] leading-7 font-semibold tracking-[-0.02em] text-foreground").children("Jurors"),
          ),
        h.section.class("overflow-hidden rounded-lg border border-border bg-card").children(
          EmptyState(h, {
            icon: IconUsers,
            title: "No jurors yet",
            description:
              "Invite jurors and choose which topics or series each person judges. Each juror gets one personal link.",
            children:
              canWrite && hasJuryRounds
                ? UiButton(h, {
                    variant: "solid",
                    onClick: JurorsWorkspaceMessage.OpenedInviteDialog({}),
                    children: [IconPlus(h, { size: 15 }), "Add juror"],
                  })
                : undefined,
          }),
        ),
        dialog,
      );
    }

    return h.div.class("flex flex-col gap-3").children(
      h.div.class("flex flex-wrap items-center justify-between gap-2").children(
        h.h2.class("text-[1.375rem] leading-7 font-semibold tracking-[-0.02em] text-foreground").children("Jurors"),
        canWrite && hasJuryRounds
          ? UiButton(h, {
              onClick: JurorsWorkspaceMessage.OpenedInviteDialog({}),
              children: [IconPlus(h), "Add juror"],
            })
          : null,
      ),
      h.section.class("@container overflow-hidden rounded-lg border border-border bg-card").children(
        model.link
          ? h.div.class("flex flex-col gap-2.5 border-b border-border bg-page/70 px-4 py-3").children(
              h.div.class("flex items-start justify-between gap-2").children(
                h.p
                  .class("text-xs text-foreground")
                  .children(
                    "Personal link for ",
                    h.span.class("font-medium").children(model.link.name),
                    ". Copy or preview it now—this link won't be shown again.",
                  ),
                UiButton(h, {
                  variant: "ghost",
                  "aria-label": "Dismiss link",
                  onClick: JurorsWorkspaceMessage.DismissedLink(),
                  children: IconX(h, { size: 15 }),
                }),
              ),
              h.div.class("flex flex-wrap items-center gap-2").children(
                UiInput(h, {
                  readOnly: true,
                  "aria-label": "Juror link",
                  value: model.link.url,
                  class: "min-w-48 flex-1 font-mono text-xs",
                }),
                UiButton(h, {
                  onClick: JurorsWorkspaceMessage.ClickedCopyLink({ url: model.link.url }),
                  children: [IconCopy(h, { size: 14 }), "Copy"],
                }),
                h.a
                  .attr("href", model.link.url)
                  .attr("target", "_blank")
                  .attr("rel", "noopener noreferrer")
                  .attr("data-slot", "button")
                  .class("inline-flex items-center gap-1.5 no-underline")
                  .children(IconExternalLink(h, { size: 14 }), "Open"),
              ),
            )
          : null,
        h.div
          .class(
            "hidden border-b border-border bg-page/50 px-4 py-2 text-[11px] font-medium text-muted-foreground @2xl:grid @2xl:grid-cols-[minmax(210px,240px)_minmax(0,1fr)_auto] @2xl:gap-x-4",
          )
          .children(
            h.span.children("Juror"),
            h.span.children("Assigned"),
            h.span.class("pr-9 text-end").children("Status"),
          ),
        h.ul.class("divide-y divide-border").children(
          ...jurors.map((juror) => {
            const rowPending = model.pendingJurorId === juror.id;
            const ballots = sortBallotsByRoundOrder(juror.ballots, rounds);
            const singleBallot = ballots.length === 1 ? ballots[0] : undefined;
            const topicBallots = ballots.filter((ballot) => ballot.topic_id !== null);
            const otherBallots = ballots.filter((ballot) => ballot.topic_id === null);
            const doneCount = ballots.filter((ballot) => ballot.submitted_at !== null).length;
            const hasActive = ballots.some((ballot) => ballot.submitted_at === null && ballot.votes > 0);
            const allDone = ballots.length > 0 && doneCount === ballots.length;
            const singleBallotStatus = singleBallot ? ballotStatusLabel(singleBallot) : null;

            const jurorHref = AppRoute.EventJudgingJuror.href({
              params: {
                organizationId,
                competitionId: competition.id,
                jurorId: juror.id,
              },
            });

            return h.li
              .key(juror.id)
              .class(
                "group relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-page/60 @2xl:grid-cols-[minmax(210px,240px)_minmax(0,1fr)_auto]",
              )
              .children(
                h.a
                  .attr("href", jurorHref)
                  .attr("title", juror.note ?? undefined)
                  .class("flex min-w-0 items-center gap-2.5 no-underline after:absolute after:inset-0")
                  .children(
                    h.span
                      .attr("aria-hidden", "true")
                      .class(
                        "inline-flex size-6.5 shrink-0 items-center justify-center rounded-full border border-border bg-page text-[10px] font-medium text-muted-foreground",
                      )
                      .children(jurorInitials(juror.name)),
                    h.div.class("flex min-w-0 flex-col").children(
                      h.span
                        .class(
                          "inline-flex items-center gap-1 truncate text-sm font-medium text-foreground group-hover:underline",
                        )
                        .children(
                          h.span.class("truncate").children(juror.name),
                          IconChevronRight(h, {
                            size: 13,
                            class:
                              "shrink-0 text-muted-foreground/60 opacity-0 transition-opacity group-hover:opacity-100",
                          }),
                        ),
                      h.span.class("truncate text-xs text-muted-foreground").children(juror.email),
                    ),
                  ),
                h.div.class("flex items-center justify-end gap-2.5 @2xl:order-3").children(
                  singleBallot && singleBallotStatus
                    ? h.div
                        .class("flex min-w-20 items-center justify-end gap-1.5")
                        .children(
                          renderBallotStatusIcon(h, singleBallot),
                          h.span
                            .class(`text-xs tabular-nums ${singleBallotStatus.toneClass}`)
                            .children(singleBallotStatus.text),
                        )
                    : ballots.length > 1
                      ? h.div.class("flex min-w-14 items-center justify-end gap-1.5").children(
                          ProgressRing(h, {
                            done: doneCount,
                            total: ballots.length,
                            size: 14,
                            active: hasActive,
                          }),
                          h.span
                            .class(
                              allDone
                                ? "text-xs font-medium text-leaf-ink tabular-nums"
                                : doneCount === 0
                                  ? "text-xs text-muted-foreground tabular-nums"
                                  : "text-xs font-medium text-foreground tabular-nums",
                            )
                            .children(`${doneCount}/${ballots.length}`),
                        )
                      : null,
                  canWrite
                    ? h.div.class("relative z-10").children(
                        ActionsMenuView(h, {
                          key: `juror-menu-${juror.id}`,
                          open: model.openMenuJurorId === juror.id,
                          label: `Actions for ${juror.name}`,
                          items: [
                            { value: "edit", label: "Edit assignments", disabled: rowPending },
                            { value: "renew", label: "New link", disabled: rowPending },
                            { value: "remove", label: "Remove", destructive: true, disabled: rowPending },
                          ],
                          onOpenChange: (open) => JurorsWorkspaceMessage.SetMenuOpen({ jurorId: juror.id, open }),
                          onPick: (action) => JurorsWorkspaceMessage.PickedJurorAction({ juror, action }),
                        }),
                      )
                    : null,
                ),
                h.div
                  .class("col-span-2 pl-9 @2xl:order-2 @2xl:col-span-1 @2xl:pl-0")
                  .children(
                    ballots.length > 0
                      ? h.div
                          .class("flex flex-wrap items-center gap-x-3 gap-y-1")
                          .children(
                            ...topicBallots.map((ballot) =>
                              renderInlineBallotItem(h, ballot, { topics, classes, divisions }),
                            ),
                            topicBallots.length > 0 && otherBallots.length > 0
                              ? h.span.attr("aria-hidden", "true").class("h-3 w-px bg-border")
                              : null,
                            ...otherBallots.map((ballot) =>
                              renderInlineBallotItem(h, ballot, { topics, classes, divisions }),
                            ),
                          )
                      : h.span.class("text-xs text-muted-foreground").children("No assignments"),
                  ),
              );
          }),
        ),
      ),
      dialog,
    );
  },
});
