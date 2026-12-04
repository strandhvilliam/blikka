import { mutationOptions, queryOptions } from "@tanstack/react-query";
import type { Caller } from "./caller.ts";
import { api, type ResponseOf, unwrap, unwrapItems } from "./client.ts";

export type Ballot = ResponseOf<"ballots.list">["items"][number];

export type BallotDetail = ResponseOf<"ballots.get">;

export type BallotVote = BallotDetail["votes"][number];

const ballotsKey = (caller: Caller) => ["ballots", caller.key] as const;

export const ballotsQuery = (caller: Caller, competitionId?: string) =>
  queryOptions({
    queryKey: [...ballotsKey(caller), "list", { competitionId }],
    queryFn: () =>
      unwrapItems(
        api(caller).GET("/portal/ballots", {
          params: { query: competitionId ? { competition_id: competitionId } : {} },
        }),
      ),
  });

export const ballotQuery = (caller: Caller, id: string) =>
  queryOptions({
    queryKey: [...ballotsKey(caller), id],
    queryFn: () => unwrap(api(caller).GET("/portal/ballots/{id}", { params: { path: { id } } })),
  });

export const voteMutation = (caller: Caller, id: string) =>
  mutationOptions({
    mutationFn: ({
      submissionId,
      ...body
    }: {
      submissionId: string;
      value?: number;
      favorite?: boolean;
      note?: string | null;
    }) =>
      unwrap(
        api(caller).PUT("/portal/ballots/{id}/votes/{submission_id}", {
          params: { path: { id, submission_id: submissionId } },
          body,
        }),
      ),
    onMutate: async (vars, { client }) => {
      const key = ballotQuery(caller, id).queryKey;

      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<BallotDetail>(key);

      if (previous) {
        const { rules } = previous.ballot;
        const existing = previous.votes.find((v) => v.submission_id === vars.submissionId);

        if (rules.method === "rating" && vars.value === undefined && !existing) {
          return { previous };
        }

        const value = rules.method === "rating" ? (vars.value ?? existing?.value ?? 1) : 1;
        const favorite = rules.favorite ? (vars.favorite ?? existing?.favorite ?? false) : false;

        const note = vars.note === undefined ? (existing?.note ?? null) : vars.note || null;

        let nextVotes = previous.votes.filter((v) => v.submission_id !== vars.submissionId);

        if (!existing && rules.method === "pick" && rules.max_votes === 1) {
          nextVotes = [];
        }

        if (!existing && rules.method === "pick" && rules.max_votes > 1 && previous.votes.length >= rules.max_votes) {
          return { previous };
        }

        if (favorite) {
          nextVotes = nextVotes.map((v) => (v.favorite ? { ...v, favorite: false } : v));
        }

        nextVotes = [...nextVotes, { submission_id: vars.submissionId, value, favorite, note }];

        client.setQueryData<BallotDetail>(key, {
          ...previous,
          ballot: { ...previous.ballot, votes: nextVotes.length },
          votes: nextVotes,
        });
      }

      return { previous };
    },
    onError: (_error, _vars, context, { client }) => {
      if (context?.previous) {
        client.setQueryData(ballotQuery(caller, id).queryKey, context.previous);
      }
    },
    onSettled: (_data, _error, _vars, _result, { client }) =>
      client.invalidateQueries({ queryKey: ballotQuery(caller, id).queryKey }),
  });

export const unvoteMutation = (caller: Caller, id: string) =>
  mutationOptions({
    mutationFn: (submissionId: string) =>
      unwrap(
        api(caller).DELETE("/portal/ballots/{id}/votes/{submission_id}", {
          params: { path: { id, submission_id: submissionId } },
        }),
      ),
    onMutate: async (submissionId, { client }) => {
      const key = ballotQuery(caller, id).queryKey;

      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<BallotDetail>(key);

      if (previous) {
        const nextVotes = previous.votes.filter((v) => v.submission_id !== submissionId);

        client.setQueryData<BallotDetail>(key, {
          ...previous,
          ballot: { ...previous.ballot, votes: nextVotes.length },
          votes: nextVotes,
        });
      }

      return { previous };
    },
    onError: (_error, _vars, context, { client }) => {
      if (context?.previous) {
        client.setQueryData(ballotQuery(caller, id).queryKey, context.previous);
      }
    },
    onSettled: (_data, _error, _vars, _result, { client }) =>
      client.invalidateQueries({ queryKey: ballotQuery(caller, id).queryKey }),
  });

export const submitBallotMutation = (caller: Caller, id: string) =>
  mutationOptions({
    mutationFn: () => unwrap(api(caller).POST("/portal/ballots/{id}/submit", { params: { path: { id } } })),
    onSuccess: (submitted, _vars, _result, { client }) => {
      client.setQueryData<BallotDetail>(ballotQuery(caller, id).queryKey, (previous) =>
        previous ? { ...previous, ballot: submitted } : previous,
      );
      client.setQueriesData<Array<Ballot>>({ queryKey: [...ballotsKey(caller), "list"] }, (previous) =>
        previous?.map((item) => (item.id === submitted.id ? submitted : item)),
      );
    },
    onSettled: (_data, _error, _vars, _result, { client }) =>
      client.invalidateQueries({ queryKey: ballotsKey(caller) }),
  });
