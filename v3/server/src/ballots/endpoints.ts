import * as Schema from "effect/Schema";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import { BallotSession } from "../auth/BallotSession.ts";
import { ListResource, PageQuery, UUID } from "../kit/schemas.ts";
import {
  Ballot,
  BallotDetail,
  BallotIncomplete,
  BallotIneligible,
  BallotNotFound,
  BallotStar,
  BallotSubmitted,
  EntryNotFound,
  RoundNotOpen,
  StarInput,
  Vote,
  VoteInput,
  VoteInvalid,
  VoteLimitReached,
  VoteList,
  VoteOrderInput,
} from "./schemas.ts";

export class BallotsApi extends HttpApiGroup.make("ballots")
  .add(
    HttpApiEndpoint.get("list", "/", {
      query: { competition_id: Schema.optionalKey(UUID), ...PageQuery },
      success: ListResource(Ballot, "BallotList"),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/:id", {
      params: { id: UUID },
      success: BallotDetail,
      error: [HttpApiError.BadRequestNoContent, BallotNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.put("vote", "/:id/votes/:entry_id", {
      params: { id: UUID, entry_id: UUID },
      payload: VoteInput,
      success: Vote,
      error: [
        HttpApiError.BadRequestNoContent,
        BallotNotFound,
        RoundNotOpen,
        BallotSubmitted,
        BallotIneligible,
        EntryNotFound,
        VoteLimitReached,
        VoteInvalid,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.delete("unvote", "/:id/votes/:entry_id", {
      params: { id: UUID, entry_id: UUID },
      success: HttpApiSchema.NoContent,
      error: [HttpApiError.BadRequestNoContent, BallotNotFound, RoundNotOpen, BallotSubmitted, BallotIneligible],
    }),
  )
  .add(
    HttpApiEndpoint.put("reorder", "/:id/order", {
      params: { id: UUID },
      payload: VoteOrderInput,
      success: VoteList,
      error: [
        HttpApiError.BadRequestNoContent,
        BallotNotFound,
        RoundNotOpen,
        BallotSubmitted,
        BallotIneligible,
        VoteInvalid,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.put("setStar", "/:id/stars/:entry_id", {
      params: { id: UUID, entry_id: UUID },
      payload: StarInput,
      success: BallotStar,
      error: [
        HttpApiError.BadRequestNoContent,
        BallotNotFound,
        RoundNotOpen,
        BallotSubmitted,
        BallotIneligible,
        EntryNotFound,
        VoteInvalid,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.delete("clearStar", "/:id/stars/:entry_id", {
      params: { id: UUID, entry_id: UUID },
      success: HttpApiSchema.NoContent,
      error: [
        HttpApiError.BadRequestNoContent,
        BallotNotFound,
        RoundNotOpen,
        BallotSubmitted,
        BallotIneligible,
        VoteInvalid,
      ],
    }),
  )
  .add(
    HttpApiEndpoint.post("submit", "/:id/submit", {
      params: { id: UUID },
      success: Ballot,
      error: [
        HttpApiError.BadRequestNoContent,
        BallotNotFound,
        RoundNotOpen,
        BallotSubmitted,
        BallotIneligible,
        BallotIncomplete,
      ],
    }),
  )
  .prefix("/portal/ballots")
  .middleware(BallotSession) {}
