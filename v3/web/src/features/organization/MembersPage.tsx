import { IconUserPlus } from "@tabler/icons-react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { useRef, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { DialogTrigger } from "@ui-sdk/react/dialog";
import { Field, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { MenuItem } from "@ui-sdk/react/menu";
import { errorText, type ResponseOf } from "@/api/client.ts";
import {
  createInvitationMutation,
  type Invitation,
  invitationsQuery,
  revokeInvitationMutation,
} from "@/api/invitations.ts";
import {
  leaveOrganizationMutation,
  membersQuery,
  removeMemberMutation,
  transferOwnershipMutation,
} from "@/api/members.ts";
import { type Organization, organizationKey } from "@/api/organizations.ts";
import { ActionsMenu } from "@/components/ActionsMenu.tsx";
import { Card } from "@/components/Card.tsx";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { Count } from "@/components/EmptyState.tsx";
import { FormDialog } from "@/components/FormDialog.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { useNow } from "@/lib/useNow.ts";
import { useCan, useOrganization } from "@/lib/useOrganization.ts";

const dashboardRoute = getRouteApi("/dashboard");

const roles = { owner: "Owner", admin: "Admin" };

type Member = ResponseOf<"members.list">[number];

export function MembersPage() {
  const organization = useOrganization();
  const { session } = dashboardRoute.useRouteContext();
  const { data: members } = useSuspenseQuery(membersQuery(organization.id));
  const { data: invitations } = useSuspenseQuery(invitationsQuery(organization.id));
  const canManage = useCan("members:write");

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-8">
      <PageHeader title="Members" description="People who can run this organization's events.">
        {canManage && <Invite organizationId={organization.id} />}
      </PageHeader>
      <Card className="overflow-hidden">
        <ul aria-label="Members">
          {members.map((member) => (
            <li
              key={member.user_id}
              className="flex items-center gap-3 border-b border-border px-5 py-2.5 last:border-0"
            >
              <Initials name={member.name || member.email} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-medium wrap-anywhere">
                  {member.name || member.email}
                  {member.user_id === session.user.id && <span className="text-muted-foreground"> (you)</span>}
                </span>
                {member.name && <span className="truncate text-sm text-muted-foreground">{member.email}</span>}
              </div>
              <span
                className={`inline-flex rounded-[7px] px-2 py-0.5 text-xs font-medium ${member.role === "owner" ? "bg-muted" : "text-muted-foreground ring-1 ring-border ring-inset"}`}
              >
                {roles[member.role]}
              </span>
              <div className="flex w-8 justify-end">
                <MemberActions
                  member={member}
                  organization={organization}
                  isSelf={member.user_id === session.user.id}
                  canManage={canManage}
                />
              </div>
            </li>
          ))}
        </ul>
      </Card>
      {invitations.length > 0 && (
        <Card className="overflow-hidden">
          <div className="px-5 py-4">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold">Invited</h2>
              <Count>{invitations.length}</Count>
            </div>
            <p className="text-sm text-muted-foreground">They join by signing in to Blikka with the invited address.</p>
          </div>
          <ul className="border-t border-border">
            {invitations.map((invitation) => (
              <PendingInvitation key={invitation.id} invitation={invitation} canManage={canManage} />
            ))}
          </ul>
        </Card>
      )}
    </main>
  );
}

type Action = "transfer" | "remove" | "leave";

function MemberActions({
  member,
  organization,
  isSelf,
  canManage,
}: {
  member: Member;
  organization: Organization;
  isSelf: boolean;
  canManage: boolean;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const transfer = useMutation(transferOwnershipMutation(organization.id));
  const remove = useMutation(removeMemberMutation(organization.id));
  const leave = useMutation(leaveOrganizationMutation(organization.id));
  const [action, setAction] = useState<Action>();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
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

  if (actions.length === 0) {
    return null;
  }

  const who = member.name || member.email;

  const dialogs = {
    transfer: {
      label: "Make owner",
      title: `Make ${who} the owner?`,
      description: "An organization has one owner. You'll become an admin, and only the new owner can hand it back.",
      confirm: async () => {
        await transfer.mutateAsync(member.user_id);
      },
      failure: "Couldn't hand over ownership. Try again.",
    },
    remove: {
      label: "Remove",
      title: `Remove ${who}?`,
      description: `They lose access to ${organization.name} and its events. You can invite them again later.`,
      confirm: () => remove.mutateAsync(member.user_id),
      failure: "Couldn't remove them. Try again.",
    },
    leave: {
      label: "Leave organization",
      title: `Leave ${organization.name}?`,
      description: "You lose access to it and its events. An admin can invite you again.",
      confirm: async () => {
        await leave.mutateAsync(member.user_id);
        await navigate({ to: "/dashboard" });
        queryClient.removeQueries({ queryKey: organizationKey(organization.id) });
      },
      failure: "Couldn't leave the organization. Try again.",
    },
  };

  return (
    <>
      <ActionsMenu ref={trigger} label={`Actions for ${who}`}>
        {actions.map((a) => (
          <MenuItem
            key={a}
            destructive={a !== "transfer"}
            onSelect={() => {
              setAction(a);
              setOpen(true);
            }}
          >
            {dialogs[a].label}
          </MenuItem>
        ))}
      </ActionsMenu>
      {action && (
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          title={dialogs[action].title}
          description={dialogs[action].description}
          action={dialogs[action].label}
          onConfirm={dialogs[action].confirm}
          failure={dialogs[action].failure}
          finalFocus={() => trigger.current}
        />
      )}
    </>
  );
}

function Initials({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium text-muted-foreground uppercase"
    >
      {name.trim().charAt(0)}
    </span>
  );
}

function PendingInvitation({ invitation, canManage }: { invitation: Invitation; canManage: boolean }) {
  const invite = useMutation(createInvitationMutation(invitation.organization_id));
  const revoke = useMutation(revokeInvitationMutation(invitation.organization_id));
  const busy = invite.isPending || revoke.isPending;
  const expiresAt = new Date(invitation.expires_at);
  const expired = expiresAt <= useNow();

  return (
    <li className="flex items-center gap-3 border-b border-border px-5 py-2.5 last:border-0">
      <Initials name={invitation.email} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{invitation.email}</span>
        {expired ? (
          <span className="flex items-center gap-1.5 text-sm">
            <span aria-hidden className="size-2 shrink-0 rounded-full bg-golden-hour" />
            Expired
          </span>
        ) : (
          <span className="text-sm text-muted-foreground">
            Expires {formatDistanceToNow(expiresAt, { addSuffix: true })}
          </span>
        )}
      </div>
      {canManage && (
        <div className="flex gap-1">
          {expired && (
            <Button disabled={busy} onClick={() => invite.mutate(invitation.email)}>
              Invite again
            </Button>
          )}
          <Button disabled={busy} onClick={() => revoke.mutate(invitation.id)}>
            Revoke
          </Button>
        </div>
      )}
    </li>
  );
}

function Invite({ organizationId }: { organizationId: string }) {
  const [open, setOpen] = useState(false);

  return (
    <FormDialog
      open={open}
      onOpenChange={setOpen}
      trigger={
        <DialogTrigger data-variant="solid">
          <IconUserPlus aria-hidden />
          Invite
        </DialogTrigger>
      }
      title="Invite a member"
      description="Members can manage the organization and all of its events."
    >
      <InviteForm organizationId={organizationId} onDone={() => setOpen(false)} />
    </FormDialog>
  );
}

function InviteForm({ organizationId, onDone }: { organizationId: string; onDone: () => void }) {
  const invite = useMutation(createInvitationMutation(organizationId));
  const [email, setEmail] = useState("");

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        invite.mutate(email.trim(), { onSuccess: onDone });
      }}
      onChange={() => invite.isError && invite.reset()}
    >
      <Field invalid={invite.isError ? true : undefined}>
        <FieldLabel>Email</FieldLabel>
        <Input
          type="email"
          autoFocus
          autoComplete="off"
          placeholder="name@example.com"
          required
          maxLength={254}
          value={email}
          onValueChange={setEmail}
        />
        {invite.isError && (
          <FieldError>
            {errorText(
              invite.error,
              { AlreadyMember: "They're already a member." },
              "Couldn't send the invitation. Try again.",
            )}
          </FieldError>
        )}
      </Field>
      <Button type="submit" data-variant="solid" className="self-end" disabled={invite.isPending || !email.trim()}>
        Send invitation
      </Button>
    </form>
  );
}
