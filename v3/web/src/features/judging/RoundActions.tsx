import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { MenuItem } from "@ui-sdk/react/menu";
import type { Competition } from "@/api/competitions.ts";
import { deleteRoundMutation, openRoundMutation, type Round, updateRoundMutation } from "@/api/rounds.ts";
import { ActionsMenu } from "@/components/ActionsMenu.tsx";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { FormError } from "@/components/FormError.tsx";
import { competitionStatus } from "@/lib/competitionStatus.ts";
import { roundState } from "@/lib/rounds.ts";
import { useNow } from "@/lib/useNow.ts";
import { windowChange } from "@/lib/window.ts";

export function RoundActions({ round, competition }: { round: Round; competition: Competition }) {
  const open = useMutation(openRoundMutation(round));
  const update = useMutation(updateRoundMutation(round));
  const remove = useMutation(deleteRoundMutation(round));
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState<"open" | "delete" | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const now = useNow();
  const state = roundState(round, now);
  const submitting = competitionStatus(competition, now) !== "Ended";

  const noun = round.target === "series" ? "series" : "photos";

  const opening = round.source_round_id
    ? "Voting starts now. The round can't go back to a draft."
    : submitting
      ? `Submissions are still open. ${round.target === "series" ? "Participants who submit" : "Photos submitted"} after this won't be in the round, and it can't go back to a draft.`
      : `The round takes the ${noun} submitted so far. It can't go back to a draft.`;

  return (
    <>
      <FormError>{update.isError && "Couldn't save. Try again."}</FormError>
      {state === "Draft" && (
        <Button data-variant="solid" onClick={() => setConfirming("open")}>
          Open round
        </Button>
      )}
      {state === "Open" && (
        <Button disabled={update.isPending} onClick={() => update.mutate(windowChange.open())}>
          Close now
        </Button>
      )}
      {state === "Closed" && (
        <Button disabled={update.isPending} onClick={() => update.mutate(windowChange.closed())}>
          Reopen
        </Button>
      )}
      <ActionsMenu ref={trigger} label={`Actions for ${round.name}`}>
        <MenuItem destructive onSelect={() => setConfirming("delete")}>
          Delete round
        </MenuItem>
      </ActionsMenu>
      <ConfirmDialog
        open={confirming === "open"}
        onOpenChange={(next) => setConfirming(next ? "open" : null)}
        variant="solid"
        title={`Open ${round.name}?`}
        description={opening}
        action="Yes, open round"
        failure="Couldn't open the round. Try again."
        failureMessages={{ RoundHasNoEntries: `There are no ${noun} to vote on yet.` }}
        onConfirm={() => open.mutateAsync(null)}
      />
      <ConfirmDialog
        open={confirming === "delete"}
        onOpenChange={(next) => setConfirming(next ? "delete" : null)}
        title={`Delete ${round.name}?`}
        description="Its voters lose access, and its votes and results are gone from Blikka."
        action="Delete forever"
        failure="Couldn't delete the round. Try again."
        finalFocus={() => trigger.current}
        onConfirm={() =>
          remove.mutateAsync().then(() =>
            navigate({
              to: "/dashboard/$organizationId/events/$competitionId/judging",
              params: { organizationId: competition.organization_id, competitionId: competition.id },
            }),
          )
        }
      />
    </>
  );
}
