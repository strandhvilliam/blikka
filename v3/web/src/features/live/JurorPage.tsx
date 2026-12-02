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
    <main className="mx-auto flex min-h-svh w-full max-w-[90rem] flex-col gap-3.5 px-4 py-4 lg:h-dvh lg:overflow-hidden lg:px-6">
      <div className="flex shrink-0 items-center justify-between gap-4">
        <Wordmark />
        <LanguageSelect />
      </div>
      {ballot ? (
        <JurorBallot caller={caller} ballotId={ballot.id} />
      ) : (
        <div className="relative mx-auto my-auto flex w-full max-w-md flex-col items-center gap-2 px-6 py-10 text-center">
          <span aria-hidden className="absolute top-0 left-0 size-3.5 border-t border-l border-foreground/20" />
          <span aria-hidden className="absolute top-0 right-0 size-3.5 border-t border-r border-foreground/20" />
          <span aria-hidden className="absolute bottom-0 left-0 size-3.5 border-b border-l border-foreground/20" />
          <span aria-hidden className="absolute right-0 bottom-0 size-3.5 border-r border-b border-foreground/20" />
          <h1 className="text-xl font-semibold tracking-tight text-balance">{m.vote_invalid_link_title()}</h1>
          <p className="max-w-sm text-sm text-balance text-muted-foreground">{m.vote_invalid_link_body()}</p>
        </div>
      )}
    </main>
  );
}

function JurorBallot({ caller, ballotId }: { caller: Caller; ballotId: string }) {
  const { data: detail } = useSuspenseQuery(ballotQuery(caller, ballotId));

  return <BallotView caller={caller} detail={detail} />;
}
