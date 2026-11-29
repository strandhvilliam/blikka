import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import { Authenticated } from "../auth/Authenticated.ts";
import { ListResource, UUID } from "../kit/schemas.ts";
import { Submission, SubmissionListQuery, SubmissionNotFound } from "./schemas.ts";

export class SubmissionsApi extends HttpApiGroup.make("submissions")
  .add(
    HttpApiEndpoint.get("list", "/", {
      query: SubmissionListQuery,
      success: ListResource(Submission, "SubmissionList"),
      error: HttpApiError.BadRequestNoContent,
    }),
  )
  .add(
    HttpApiEndpoint.get("get", "/:id", {
      params: { id: UUID },
      success: Submission,
      error: [HttpApiError.BadRequestNoContent, SubmissionNotFound],
    }),
  )
  .prefix("/submissions")
  .middleware(Authenticated) {}
