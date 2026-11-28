import { IconArrowLeft } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link, getRouteApi } from "@tanstack/react-router";
import { ballotQuery } from "@/api/ballots.ts";
import { guestCaller } from "@/api/caller.ts";
import { BallotView } from "./BallotView.tsx";

const route = getRouteApi("/e/$slug_/vote/$ballotId");

export function VotePage() {
  const competition = route.useLoaderData();
  const { slug, ballotId } = route.useParams();
  const caller = guestCaller(competition.id);
  // A ballot that isn't this participant's is a 404 from the Api, which leaves detail undefined.
  const { data: detail, isPending } = useQuery(ballotQuery(caller, ballotId));

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-5xl flex-col gap-6 px-4 py-8 md:px-8">
      <Link
        to="/e/$slug"
        params={{ slug }}
        className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground no-underline hover:text-foreground"
      >
        <IconArrowLeft aria-hidden className="size-4" />
        {competition.name}
      </Link>
      {detail && <BallotView caller={caller} detail={detail} />}
      {!isPending && !detail && (
        <p className="text-sm text-muted-foreground">This vote isn't open to you. Go back to the event to see yours.</p>
      )}
    </main>
  );
}
