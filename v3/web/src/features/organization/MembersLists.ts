import { formatDistanceToNow } from "date-fns";
import * as Schema from "effect/Schema";
import type * as Html from "effect/ui/html/Html";
import type { Invitation } from "@/api/invitations.ts";
import type { Member } from "@/api/members.ts";
import type { Organization } from "@/api/organizations.ts";
import type { SessionUser } from "@/api/session.ts";
import { ActionsMenuView } from "@/components/ActionsMenu.ts";
import { Card } from "@/components/Card.ts";
import { Count } from "@/components/EmptyState.ts";
import { UiButton } from "@/components/ui/kit.ts";

const roles = { owner: "Owner", admin: "Admin" } as const;

export const MemberActionSchema = Schema.Literals(["transfer", "remove", "leave"]);

export type MemberAction = typeof MemberActionSchema.Type;

const actionLabels: Readonly<Record<MemberAction, string>> = {
  transfer: "Make owner",
  remove: "Remove",
  leave: "Leave organization",
};

export const memberDialogCopy = (action: MemberAction, who: string, organization: Organization) => {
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
  const actions: Array<MemberAction> = [];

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

export const MembersListCard = <M>(
  h: Html.H<M>,
  opts: {
    readonly organization: Organization;
    readonly members: ReadonlyArray<Member>;
    readonly session: SessionUser;
    readonly canManage: boolean;
    readonly openMenuMemberId: string | null;
    readonly onMenuOpenChange: (memberId: string | null) => M;
    readonly onSelectAction: (action: MemberAction, memberId: string, who: string) => M;
  },
) =>
  Card(h, {
    class: "overflow-hidden",
    children: h.ul.attr("aria-label", "Members").children(
      ...opts.members.map((member) => {
        const isSelf = member.user_id === opts.session.id;
        const who = member.name || member.email;
        const actions = memberActionsFor(member, opts.organization, isSelf, opts.canManage);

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
                    open: opts.openMenuMemberId === member.id,
                    label: `Actions for ${who}`,
                    items: actions.map((action) => ({
                      value: action,
                      label: actionLabels[action],
                      destructive: action !== "transfer",
                    })),
                    onOpenChange: (open) => opts.onMenuOpenChange(open ? member.id : null),
                    onPick: (value) => {
                      if (value === "transfer" || value === "remove" || value === "leave") {
                        return opts.onSelectAction(value, member.id, who);
                      }

                      return opts.onMenuOpenChange(null);
                    },
                  })
                : null,
            ),
          );
      }),
    ),
  });

export const InvitationsCard = <M>(
  h: Html.H<M>,
  opts: {
    readonly invitations: ReadonlyArray<Invitation>;
    readonly busyInvitationIds: ReadonlyArray<string>;
    readonly canManage: boolean;
    readonly now: Date;
    readonly onReinvite: (invitation: Invitation) => M;
    readonly onRevoke: (invitation: Invitation) => M;
  },
) =>
  Card(h, {
    class: "overflow-hidden",
    children: [
      h.div
        .class("px-5 py-4")
        .children(
          h.div
            .class("flex items-center gap-2")
            .children(h.h2.class("font-semibold").children("Invited"), Count(h, String(opts.invitations.length))),
          h.p
            .class("text-sm text-muted-foreground")
            .children("They join by signing in to Blikka with the invited address."),
        ),
      h.ul.class("border-t border-border").children(
        ...opts.invitations.map((invitation) => {
          const busy = opts.busyInvitationIds.includes(invitation.id);
          const expiresAt = new Date(invitation.expires_at);
          const expired = expiresAt <= opts.now;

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
                          h.span.attr("aria-hidden", "true").class("size-2 shrink-0 rounded-full bg-golden-hour"),
                          "Expired",
                        )
                    : h.span
                        .class("text-sm text-muted-foreground")
                        .children(`Expires ${formatDistanceToNow(expiresAt, { addSuffix: true })}`),
                ),
              opts.canManage
                ? h.div.class("flex gap-1").children(
                    expired
                      ? UiButton(h, {
                          disabled: busy,
                          onClick: opts.onReinvite(invitation),
                          children: "Invite again",
                        })
                      : null,
                    UiButton(h, {
                      disabled: busy,
                      "data-agent-confirm": `Revokes the invitation for ${invitation.email}`,
                      onClick: opts.onRevoke(invitation),
                      children: "Revoke",
                    }),
                  )
                : null,
            );
        }),
      ),
    ],
  });
