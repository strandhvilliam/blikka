import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { ballotQuery, ballotsQuery } from "@/api/ballots.ts";
import { type Caller, jurorCaller } from "@/api/caller.ts";
import { LanguageSelect } from "@/components/LanguageSelect.tsx";
import { Wordmark } from "@/components/Wordmark.tsx";
import { m } from "@/paraglide/messages.js";
import { BallotView } from "./BallotView.tsx";

const route = getRouteApi("/judge/$token");

export function JurorPage() {
  const { token } = route.useParams();
  const caller = jurorCaller(token);
  const { data: ballots } = useSuspenseQuery(ballotsQuery(caller));
  const ballot = ballots[0];

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-5xl flex-col gap-6 px-4 py-8 md:px-8">
      <div className="flex items-center justify-between gap-4">
        <Wordmark />
        <LanguageSelect />
      </div>
      {ballot ? (
        <JurorBallot caller={caller} ballotId={ballot.id} />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          <h1 className="text-xl font-semibold">{m.vote_invalid_link_title()}</h1>
          <p className="max-w-sm text-sm text-muted-foreground">{m.vote_invalid_link_body()}</p>
        </div>
      )}
    </main>
  );
}

function JurorBallot({ caller, ballotId }: { caller: Caller; ballotId: string }) {
  const { data: detail } = useSuspenseQuery(ballotQuery(caller, ballotId));

  return <BallotView caller={caller} detail={detail} />;
}
