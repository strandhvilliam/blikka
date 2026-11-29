import { IconCopy } from "@tabler/icons-react";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { MenuItem } from "@ui-sdk/react/menu";
import { toast } from "@ui-sdk/react/toast";
import { errorText } from "@/api/client.ts";
import {
  inviteJurorMutation,
  jurorLink,
  renewLinkMutation,
  revokeVoterMutation,
  type Round,
  type Voter,
  votersQuery,
} from "@/api/rounds.ts";
import { ActionsMenu } from "@/components/ActionsMenu.tsx";
import { Counter } from "@/components/Counter.tsx";
import { Count } from "@/components/EmptyState.tsx";
import { FormError } from "@/components/FormError.tsx";
import { Section } from "@/components/Section.tsx";
import { whileOpen } from "@/lib/live.ts";

export function Voters({ round, canWrite }: { round: Round; canWrite: boolean }) {
  if (round.voters === "participants") {
    return (
      <Section
        title="Voters"
        description="Participants vote from the event page while the round is open. Their own photos are left out."
        aside={
          <span className="text-sm text-muted-foreground">
            <Counter value={round.voted} /> {round.voted === 1 ? "has" : "have"} voted
          </span>
        }
      />
    );
  }

  return <JurorVoters round={round} canWrite={canWrite} />;
}

function JurorVoters({ round, canWrite }: { round: Round; canWrite: boolean }) {
  const { data: voters } = useSuspenseQuery({ ...votersQuery(round), refetchInterval: () => whileOpen(round) });
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);

  return (
    <Section
      title={
        <span className="flex items-center gap-2">
          Jury <Count>{voters.length}</Count>
        </span>
      }
      description="Each juror gets a personal link. Send it to them yourself. Blikka doesn't email it yet."
    >
      {link && (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-page p-3">
          <p className="text-sm">
            Link for <span className="font-medium">{link.name}</span>. It is shown once. Copy it now.
          </p>
          <div className="flex items-center gap-2">
            <Input readOnly aria-label="Juror link" value={link.url} className="font-mono text-xs" />
            <Button
              aria-label="Copy link"
              onClick={() => {
                void navigator.clipboard
                  .writeText(link.url)
                  .then(() => toast.success("Juror link copied"))
                  .catch(() => toast.error("Couldn't copy the link."));
              }}
            >
              <IconCopy aria-hidden />
            </Button>
          </div>
        </div>
      )}
      {voters.length > 0 && (
        <ul className="-mx-5 border-y border-border">
          {voters.map((voter) => (
            <JurorRow
              key={voter.id}
              round={round}
              voter={voter}
              canWrite={canWrite}
              onLink={(url) => setLink({ name: voter.name, url })}
            />
          ))}
        </ul>
      )}
      {canWrite && <InviteJuror round={round} onLink={setLink} />}
    </Section>
  );
}

function JurorRow({
  round,
  voter,
  canWrite,
  onLink,
}: {
  round: Round;
  voter: Voter;
  canWrite: boolean;
  onLink: (url: string) => void;
}) {
  const renew = useMutation(renewLinkMutation(round));
  const revoke = useMutation(revokeVoterMutation(round));

  return (
    <li className="flex items-center gap-3 border-b border-border px-5 py-2.5 last:border-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-medium wrap-anywhere">{voter.name}</span>
        <span className="truncate text-sm text-muted-foreground">{voter.email}</span>
      </div>
      <span className="text-sm text-muted-foreground">
        {voter.submitted_at ? "Done" : voter.votes > 0 ? `${voter.votes} votes` : "Not started"}
      </span>
      {canWrite && (
        <ActionsMenu label={`Actions for ${voter.name}`}>
          <MenuItem
            disabled={renew.isPending || revoke.isPending}
            onSelect={() =>
              renew.mutate(voter.id, {
                onSuccess: ({ token }) => onLink(jurorLink(token)),
                onError: () => toast.error("Couldn't renew the juror's link. Try again."),
              })
            }
          >
            New link
          </MenuItem>
          <MenuItem
            destructive
            disabled={renew.isPending || revoke.isPending}
            onSelect={() =>
              revoke.mutate(voter.id, {
                onError: () => toast.error("Couldn't remove the juror. Try again."),
              })
            }
          >
            Remove
          </MenuItem>
        </ActionsMenu>
      )}
    </li>
  );
}

function InviteJuror({ round, onLink }: { round: Round; onLink: (link: { name: string; url: string }) => void }) {
  const invite = useMutation(inviteJurorMutation(round));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        invite.mutate(
          { name: name.trim(), email: email.trim() },
          {
            onSuccess: ({ voter, token }) => {
              onLink({ name: voter.name, url: jurorLink(token) });
              setName("");
              setEmail("");
            },
          },
        );
      }}
      onChange={() => invite.isError && invite.reset()}
    >
      <div className="flex flex-wrap items-end gap-3">
        <Field className="min-w-40 flex-1">
          <FieldLabel>Name</FieldLabel>
          <Input required maxLength={100} value={name} onValueChange={setName} />
        </Field>
        <Field className="min-w-48 flex-1">
          <FieldLabel>Email</FieldLabel>
          <Input
            type="email"
            required
            maxLength={254}
            autoComplete="off"
            placeholder="name@example.com"
            value={email}
            onValueChange={setEmail}
          />
        </Field>
        <Button type="submit" disabled={invite.isPending || !name.trim() || !email.trim()}>
          Add juror
        </Button>
      </div>
      <FormError>
        {invite.isError &&
          errorText(
            invite.error,
            { VoterAlreadyInvited: "That email is already on this jury." },
            "Couldn't add the juror. Try again.",
          )}
      </FormError>
    </form>
  );
}
