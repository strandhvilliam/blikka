import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { BallotSession } from "../auth/BallotSession.ts";
import { UUID } from "../kit/schemas.ts";
import {
  Ballot,
  BallotDetail,
  BallotNotFound,
  BallotSubmitted,
  EntryNotFound,
  RoundNotOpen,
  Vote,
  VoteInput,
  VoteInvalid,
  VoteLimitReached,
} from "./schemas.ts";

export class BallotsApi extends HttpApiGroup.make("ballots")
  .add(
    HttpApiEndpoint.get("list", "/ballots", {
      query: { competition_id: Schema.optionalKey(UUID) },
      success: Schema.Array(Ballot),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/ballots/:id", {
      params: { id: UUID },
      success: BallotDetail,
      error: [HttpApiError.BadRequestNoContent, BallotNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.put("vote", "/ballots/:id/votes/:submission_id", {
      params: { id: UUID, submission_id: UUID },
      payload: VoteInput,
      success: Vote,
      error: [
        HttpApiError.BadRequestNoContent,
        BallotNotFound,
        RoundNotOpen,
        BallotSubmitted,
        EntryNotFound,
        VoteLimitReached,
        VoteInvalid,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.delete("unvote", "/ballots/:id/votes/:submission_id", {
      params: { id: UUID, submission_id: UUID },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, BallotNotFound, RoundNotOpen, BallotSubmitted],
    }),
  )
  .add(
    HttpApiEndpoint.post("submit", "/ballots/:id/submit", {
      params: { id: UUID },
      success: Ballot,
      error: [HttpApiError.BadRequestNoContent, BallotNotFound, RoundNotOpen, BallotSubmitted],
    }),
  )
  .middleware(BallotSession) {}
