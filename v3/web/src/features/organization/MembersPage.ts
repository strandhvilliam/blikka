import { formatDistanceToNow } from "date-fns";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { errorText, trustedJson } from "@/api/client.ts";
import { CreateInvitation, InvitationsQuery, RevokeInvitation } from "@/api/invitations.ts";
import { LeaveOrganization, type Member, MembersQuery, RemoveMember, TransferOwnership } from "@/api/members.ts";
import { type Organization, OrganizationQuery } from "@/api/organizations.ts";
import type { SessionUser } from "@/api/session.ts";
import { ActionsMenuView } from "@/components/ActionsMenu.ts";
import { Card } from "@/components/Card.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { Count } from "@/components/EmptyState.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { IconUserPlus } from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { UiButton, UiField, UiInput } from "@/components/ui/kit.ts";
import { toastError, toastSuccess } from "@/components/ui/toast.ts";
import { NowShared } from "@/lib/now.ts";
import { AppNavigation } from "@/routes/routes.ts";

const roles = { owner: "Owner", admin: "Admin" } as const;

const ActionSchema = Schema.Literals(["transfer", "remove", "leave"]);

type Action = typeof ActionSchema.Type;

const actionLabels: Readonly<Record<Action, string>> = {
  transfer: "Make owner",
  remove: "Remove",
  leave: "Leave organization",
};

const ConfirmingSchema = Schema.Struct({
  action: ActionSchema,
  memberId: Schema.String,
  who: Schema.String,
});

const memberDialogCopy = (action: Action, who: string, organization: Organization) => {
  if (action === "transfer") {
    return {
      title: `Make ${who} the owner?`,
      description: "An organization has one owner. You'll become an admin, and only the new owner can hand it back.",
      confirmLabel: "Transfer ownership",
      failure: "Couldn't hand over ownership. Try again.",
    };
  }

  if (action === "remove") {
    return {
      title: `Remove ${who}?`,
      description: `They lose access to ${organization.name} and its events. You can invite them again later.`,
      confirmLabel: "Remove member",
      failure: "Couldn't remove them. Try again.",
    };
  }

  return {
    title: `Leave ${organization.name}?`,
    description: "You lose access to it and its events. An admin can invite you again.",
    confirmLabel: "Yes, leave",
    failure: "Couldn't leave the organization. Try again.",
  };
};

const memberActionsFor = (member: Member, organization: Organization, isSelf: boolean, canManage: boolean) => {
  const actions: Array<Action> = [];

  if (organization.role === "owner" && !isSelf) {
    actions.push("transfer");
  }

  if (canManage && !isSelf && member.role !== "owner") {
    actions.push("remove");
  }

  if (isSelf && member.role !== "owner") {
    actions.push("leave");
  }

  return actions;
};

const Initials = <M>(h: Html.H<M>, name: string) =>
  h.span
    .attr("aria-hidden", "true")
    .class(
      "grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium text-muted-foreground uppercase",
    )
    .children(name.trim().charAt(0));

const MembersMessage = UiSchema.TaggedEnum({
  ResetOrganization: {},
  SetMenuOpen: { memberId: Schema.NullOr(Schema.String) },
  SelectedAction: { action: ActionSchema, memberId: Schema.String, who: Schema.String },
  SetConfirmOpen: { open: Schema.Boolean },
  ConfirmedAction: {},
  SucceededAction: { action: ActionSchema },
  FailedAction: { message: Schema.String },
  SetInviteOpen: { open: Schema.Boolean },
  UpdatedInviteEmail: { email: Schema.String },
  SubmittedInvite: {},
  SucceededInvite: {},
  FailedInvite: { message: Schema.String },
  ClickedReinvite: { id: Schema.String, organizationId: Schema.String, email: Schema.String },
  SucceededReinvite: { id: Schema.String, email: Schema.String },
  FailedReinvite: { id: Schema.String },
  ClickedRevoke: { id: Schema.String, organizationId: Schema.String },
  SucceededRevoke: { id: Schema.String },
  FailedRevoke: { id: Schema.String },
});

const MembersModel = Schema.Struct({
  openMenuMemberId: Schema.NullOr(Schema.String),
  confirming: Schema.NullOr(ConfirmingSchema),
  confirmError: Schema.NullOr(Schema.String),
  inviteOpen: Schema.Boolean,
  inviteEmail: Schema.String,
  inviteError: Schema.NullOr(Schema.String),
  inviteSubmitting: Schema.Boolean,
  busyInvitationIds: Schema.Array(Schema.String),
});

const emptyModel = (): typeof MembersModel.Type => ({
  openMenuMemberId: null,
  confirming: null,
  confirmError: null,
  inviteOpen: false,
  inviteEmail: "",
  inviteError: null,
  inviteSubmitting: false,
  busyInvitationIds: [],
});

export const MembersPage = Html.component({
  name: "MembersPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    session: trustedJson<SessionUser>(),
  }),
  model: MembersModel,
  message: MembersMessage,
  reads: { now: NowShared },
  queries: {
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
    members: {
      query: MembersQuery,
      args: ({ props }) => ({ organizationId: props.organizationId }),
    },
    invitations: {
      query: InvitationsQuery,
      args: ({ props }) => ({ organizationId: props.organizationId }),
    },
  },
}).make({
  init: emptyModel,
  onPropsChange: (props, previous) =>
    props.organizationId !== previous.organizationId ? MembersMessage.ResetOrganization() : undefined,
  update: {
    ResetOrganization: ($) => $.set(emptyModel()),
    SetMenuOpen: ($, { memberId }) => $.evolve({ openMenuMemberId: memberId }),
    SelectedAction: ($, { action, memberId, who }) =>
      $.evolve({
        openMenuMemberId: null,
        confirming: { action, memberId, who },
        confirmError: null,
      }),
    SetConfirmOpen: ($, { open }) => (open ? $.model : $.evolve({ confirming: null, confirmError: null })),
    ConfirmedAction: ($) => {
      const confirming = $.model.confirming;
      const orgResult = $.queries.organization;

      if (confirming === null || !AsyncResult.isSuccess(orgResult)) {
        return $.model;
      }

      const copy = memberDialogCopy(confirming.action, confirming.who, orgResult.value);

      if (confirming.action === "transfer") {
        return $.evolve({ confirmError: null }).run(
          TransferOwnership.make({
            organizationId: $.props.organizationId,
            memberId: confirming.memberId,
          }).pipe(
            Command.match({
              onSuccess: () => MembersMessage.SucceededAction({ action: "transfer" }),
              onFailure: () => MembersMessage.FailedAction({ message: copy.failure }),
            }),
          ),
        );
      }

      if (confirming.action === "remove") {
        return $.evolve({ confirmError: null }).run(
          RemoveMember.make({
            organizationId: $.props.organizationId,
            memberId: confirming.memberId,
          }).pipe(
            Command.match({
              onSuccess: () => MembersMessage.SucceededAction({ action: "remove" }),
              onFailure: () => MembersMessage.FailedAction({ message: copy.failure }),
            }),
          ),
        );
      }

      return $.evolve({ confirmError: null }).run(
        LeaveOrganization.make({ memberId: confirming.memberId }).pipe(
          Command.match({
            onSuccess: () => MembersMessage.SucceededAction({ action: "leave" }),
            onFailure: () => MembersMessage.FailedAction({ message: copy.failure }),
          }),
        ),
      );
    },
    SucceededAction: ($, { action }) => {
      const next = $.evolve({ confirming: null, confirmError: null });

      if (action === "leave") {
        return next.run(AppNavigation.DashboardIndex.push().pipe(Command.asNoop));
      }

      return next;
    },
    FailedAction: ($, { message }) => $.evolve({ confirmError: message }),
    SetInviteOpen: ($, { open }) =>
      $.evolve({
        inviteOpen: open,
        inviteEmail: "",
        inviteError: null,
        inviteSubmitting: false,
      }),
    UpdatedInviteEmail: ($, { email }) => $.evolve({ inviteEmail: email, inviteError: null }),
    SubmittedInvite: ($) => {
      const email = $.model.inviteEmail.trim();

      if (!email || $.model.inviteSubmitting) {
        return $.model;
      }

      return $.evolve({ inviteError: null, inviteSubmitting: true }).run(
        CreateInvitation.make({ organizationId: $.props.organizationId, email }).pipe(
          Command.match({
            onSuccess: () => MembersMessage.SucceededInvite(),
            onFailure: (error) =>
              MembersMessage.FailedInvite({
                message: errorText(
                  error,
                  { AlreadyMember: "They're already a member." },
                  "Couldn't send the invitation. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    SucceededInvite: ($) =>
      $.evolve({
        inviteOpen: false,
        inviteEmail: "",
        inviteError: null,
        inviteSubmitting: false,
      }),
    FailedInvite: ($, { message }) => $.evolve({ inviteError: message, inviteSubmitting: false }),
    ClickedReinvite: ($, { id, organizationId, email }) => {
      if ($.model.busyInvitationIds.includes(id)) {
        return $.model;
      }

      return $.evolve({ busyInvitationIds: [...$.model.busyInvitationIds, id] }).run(
        CreateInvitation.make({ organizationId, email }).pipe(
          Command.match({
            onSuccess: () => MembersMessage.SucceededReinvite({ id, email }),
            onFailure: () => MembersMessage.FailedReinvite({ id }),
          }),
        ),
      );
    },
    SucceededReinvite: ($, { id, email }) =>
      $.evolve({
        busyInvitationIds: $.model.busyInvitationIds.filter((item) => item !== id),
      }).run(toastSuccess(`Invited ${email} again`)),
    FailedReinvite: ($, { id }) =>
      $.evolve({
        busyInvitationIds: $.model.busyInvitationIds.filter((item) => item !== id),
      }).run(toastError("Couldn't send the invitation. Try again.")),
    ClickedRevoke: ($, { id, organizationId }) => {
      if ($.model.busyInvitationIds.includes(id)) {
        return $.model;
      }

      return $.evolve({ busyInvitationIds: [...$.model.busyInvitationIds, id] }).run(
        RevokeInvitation.make({ organizationId, id }).pipe(
          Command.match({
            onSuccess: () => MembersMessage.SucceededRevoke({ id }),
            onFailure: () => MembersMessage.FailedRevoke({ id }),
          }),
        ),
      );
    },
    SucceededRevoke: ($, { id }) =>
      $.evolve({
        busyInvitationIds: $.model.busyInvitationIds.filter((item) => item !== id),
      }),
    FailedRevoke: ($, { id }) =>
      $.evolve({
        busyInvitationIds: $.model.busyInvitationIds.filter((item) => item !== id),
      }).run(toastError("Couldn't revoke the invitation. Try again.")),
  },
  view: (h, model) => {
    const orgResult = h.queries.organization;
    const membersResult = h.queries.members;
    const invitationsResult = h.queries.invitations;

    if (
      AsyncResult.isFailure(orgResult) ||
      AsyncResult.isFailure(membersResult) ||
      AsyncResult.isFailure(invitationsResult)
    ) {
      return RouteError(h);
    }

    if (
      !AsyncResult.isSuccess(orgResult) ||
      !AsyncResult.isSuccess(membersResult) ||
      !AsyncResult.isSuccess(invitationsResult)
    ) {
      return RoutePending(h);
    }

    const organization = orgResult.value;
    const members = membersResult.value;
    const invitations = invitationsResult.value;
    const { session } = h.props;
    const canManage = organization.permissions.includes("members:write");
    const now = new Date(h.reads.now);

    const dialog = model.confirming
      ? memberDialogCopy(model.confirming.action, model.confirming.who, organization)
      : null;

    const confirmingPending =
      h.isRunning(TransferOwnership) || h.isRunning(RemoveMember) || h.isRunning(LeaveOrganization);

    return h.main.class("mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-8").children(
      PageHeader(h, {
        title: "Members",
        description: "People who can run this organization's events.",
        actions: canManage
          ? UiButton(h, {
              variant: "solid",
              onClick: MembersMessage.SetInviteOpen({ open: true }),
              children: [IconUserPlus(h), "Invite"],
            })
          : undefined,
      }),
      canManage
        ? FormDialogView(h, {
            key: "invite-member-dialog",
            open: model.inviteOpen,
            title: "Invite a member",
            description: "Members can manage the organization and all of its events.",
            onOpenChange: (open) => MembersMessage.SetInviteOpen({ open }),
            children: h.form
              .class("flex flex-col gap-6")
              .on("submit", MembersMessage.SubmittedInvite())
              .children(
                UiField(h, {
                  id: "invite-member-email",
                  label: "Email",
                  error: model.inviteError,
                  children: UiInput(h, {
                    id: "invite-member-email",
                    type: "email",
                    autofocus: true,
                    autocomplete: "off",
                    placeholder: "name@example.com",
                    required: true,
                    maxLength: 254,
                    invalid: model.inviteError !== null,
                    value: model.inviteEmail,
                    onInput: (email) => MembersMessage.UpdatedInviteEmail({ email }),
                  }),
                }),
                UiButton(h, {
                  type: "submit",
                  variant: "solid",
                  class: "self-end",
                  disabled: model.inviteSubmitting || !model.inviteEmail.trim(),
                  pending: model.inviteSubmitting,
                  children: "Send invitation",
                }),
              ),
          })
        : null,
      Card(h, {
        class: "overflow-hidden",
        children: h.ul.attr("aria-label", "Members").children(
          ...members.map((member) => {
            const isSelf = member.user_id === session.id;
            const who = member.name || member.email;
            const actions = memberActionsFor(member, organization, isSelf, canManage);

            return h.li
              .key(member.id)
              .class("flex items-center gap-3 border-b border-border px-5 py-2.5 last:border-0")
              .children(
                Initials(h, who),
                h.div
                  .class("flex min-w-0 flex-1 flex-col")
                  .children(
                    h.span
                      .class("text-sm font-medium wrap-anywhere")
                      .children(who, isSelf ? h.span.class("text-muted-foreground").children(" (you)") : null),
                    member.name ? h.span.class("truncate text-sm text-muted-foreground").children(member.email) : null,
                  ),
                h.span
                  .class(
                    `inline-flex rounded-[7px] px-2 py-0.5 text-xs font-medium ${member.role === "owner" ? "bg-muted" : "text-muted-foreground ring-1 ring-border ring-inset"}`,
                  )
                  .children(roles[member.role]),
                h.div.class("flex w-8 justify-end").children(
                  actions.length > 0
                    ? ActionsMenuView(h, {
                        key: `member-actions-${member.id}`,
                        open: model.openMenuMemberId === member.id,
                        label: `Actions for ${who}`,
                        items: actions.map((action) => ({
                          value: action,
                          label: actionLabels[action],
                          destructive: action !== "transfer",
                        })),
                        onOpenChange: (open) => MembersMessage.SetMenuOpen({ memberId: open ? member.id : null }),
                        onPick: (value) => {
                          if (value === "transfer" || value === "remove" || value === "leave") {
                            return MembersMessage.SelectedAction({ action: value, memberId: member.id, who });
                          }

                          return MembersMessage.SetMenuOpen({ memberId: null });
                        },
                      })
                    : null,
                ),
              );
          }),
        ),
      }),
      ConfirmDialogView(h, {
        key: "member-action-confirm",
        open: dialog !== null,
        variant: model.confirming?.action === "transfer" ? "solid" : "destructive",
        title: dialog?.title ?? "",
        description: dialog?.description ?? "",
        action: dialog?.confirmLabel ?? "",
        pending: confirmingPending,
        error: model.confirmError,
        onOpenChange: (open) => MembersMessage.SetConfirmOpen({ open }),
        onConfirm: MembersMessage.ConfirmedAction(),
      }),
      invitations.length > 0
        ? Card(h, {
            class: "overflow-hidden",
            children: [
              h.div
                .class("px-5 py-4")
                .children(
                  h.div
                    .class("flex items-center gap-2")
                    .children(h.h2.class("font-semibold").children("Invited"), Count(h, String(invitations.length))),
                  h.p
                    .class("text-sm text-muted-foreground")
                    .children("They join by signing in to Blikka with the invited address."),
                ),
              h.ul.class("border-t border-border").children(
                ...invitations.map((invitation) => {
                  const busy = model.busyInvitationIds.includes(invitation.id);
                  const expiresAt = new Date(invitation.expires_at);
                  const expired = expiresAt <= now;

                  return h.li
                    .key(invitation.id)
                    .class("flex items-center gap-3 border-b border-border px-5 py-2.5 last:border-0")
                    .children(
                      Initials(h, invitation.email),
                      h.div
                        .class("flex min-w-0 flex-1 flex-col")
                        .children(
                          h.span.class("truncate text-sm font-medium").children(invitation.email),
                          expired
                            ? h.span
                                .class("flex items-center gap-1.5 text-sm")
                                .children(
                                  h.span
                                    .attr("aria-hidden", "true")
                                    .class("size-2 shrink-0 rounded-full bg-golden-hour"),
                                  "Expired",
                                )
                            : h.span
                                .class("text-sm text-muted-foreground")
                                .children(`Expires ${formatDistanceToNow(expiresAt, { addSuffix: true })}`),
                        ),
                      canManage
                        ? h.div.class("flex gap-1").children(
                            expired
                              ? UiButton(h, {
                                  disabled: busy,
                                  onClick: MembersMessage.ClickedReinvite({
                                    id: invitation.id,
                                    organizationId: invitation.organization_id,
                                    email: invitation.email,
                                  }),
                                  children: "Invite again",
                                })
                              : null,
                            UiButton(h, {
                              disabled: busy,
                              "data-agent-confirm": `Revokes the invitation for ${invitation.email}`,
                              onClick: MembersMessage.ClickedRevoke({
                                id: invitation.id,
                                organizationId: invitation.organization_id,
                              }),
                              children: "Revoke",
                            }),
                          )
                        : null,
                    );
                }),
              ),
            ],
          })
        : null,
    );
  },
});
