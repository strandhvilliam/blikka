import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ballotsQuery } from "@/api/ballots.ts";
import { guestCaller } from "@/api/caller.ts";
import { type LiveCompetition, type LiveParticipant, liveTopicsQuery } from "@/api/live.ts";
import { formatReference } from "@/lib/reference.ts";
import { roundState } from "@/lib/rounds.ts";
import { Topics } from "./Topics.tsx";

export function YourRegistration({
  competition,
  participant,
}: {
  competition: LiveCompetition;
  participant: LiveParticipant;
}) {
  const { data: topics } = useQuery(liveTopicsQuery(competition.id, participant.id));
  const inClass = competition.classes.find((c) => c.id === participant.class_id);
  const division = competition.divisions.find((d) => d.id === participant.division_id);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="font-medium">You're registered</p>
        <p className="text-sm text-muted-foreground wrap-anywhere">
          {participant.name || participant.email}
          {inClass && ` · ${inClass.name}`}
          {division && ` · ${division.name}`}
        </p>
      </div>
      <div className="flex flex-col items-center gap-1 rounded-xl border border-border px-4 py-3">
        <p className="text-sm text-muted-foreground">Your participant number</p>
        <p className="font-mono text-3xl font-semibold tabular-nums">
          {formatReference(competition, participant.reference)}
        </p>
      </div>
      {topics && <Topics competition={competition} participantId={participant.id} topics={topics} />}
      <Ballots competition={competition} />
    </div>
  );
}

function Ballots({ competition }: { competition: LiveCompetition }) {
  const { data: ballots = [] } = useQuery(ballotsQuery(guestCaller(competition.id), competition.id));
  const open = ballots.filter((ballot) => roundState(ballot) === "Open");

  if (open.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="font-medium">Voting is open</p>
      <ul className="flex flex-col divide-y divide-border border-y border-border text-left">
        {open.map((ballot) => (
          <li key={ballot.id} className="flex items-center gap-3 py-3">
            <span className="min-w-0 flex-1 font-medium wrap-anywhere">{ballot.round_name}</span>
            <Link
              to="/e/$slug/vote/$ballotId"
              params={{ slug: competition.slug, ballotId: ballot.id }}
              className="text-sm font-medium"
            >
              {ballot.submitted_at ? "See your votes" : "Vote"}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
