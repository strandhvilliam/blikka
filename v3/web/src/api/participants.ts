import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import type { operations } from "@/api.gen.ts";
import {
  ApiClient,
  ApiError,
  type BodyOf,
  type ResponseOf,
  trustedJson,
  unwrapEffect,
  unwrapItemsEffect,
} from "./client.ts";
import { EventTag } from "./competitions.ts";

type ListQuery = operations["participants.list"]["parameters"]["query"];

export type ParticipantList = ResponseOf<"participants.list">;

export type Participant = ParticipantList["items"][number];

export type ParticipantStatus = Participant["status"];

export type ParticipantSorting = NonNullable<ListQuery["sorting"]>;

export type ParticipantSearch = Omit<ListQuery, "competition_id" | "page" | "limit"> & { page?: number | undefined };

export type Submission = ResponseOf<"submissions.list">["items"][number];

export const PAGE_SIZE = 50;

export const ParticipantsTag = Query.Tag("participants");

export const ParticipantsListTag = Query.Tag("participants/list");

export class ParticipantsQuery extends Query.Service<ParticipantsQuery>()("participants/List", {
  args: {
    competitionId: Schema.String,
    search: trustedJson<ParticipantSearch>(),
  },
  success: trustedJson<ParticipantList>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [ParticipantsTag, ParticipantsListTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId, search }) => {
        const { page, ...rest } = search;

        const query: Record<string, string | undefined> & { competition_id: string; limit: string; page?: string } = {
          ...rest,
          competition_id: competitionId,
          limit: String(PAGE_SIZE),
        };

        if (page !== undefined) {
          query.page = String(page);
        }

        return unwrapEffect(() =>
          api.client().GET("/participants", {
            params: { query },
          }),
        );
      };
    }),
  );
}

export class ParticipantQuery extends Query.Service<ParticipantQuery>()("participants/Get", {
  args: { competitionId: Schema.String, id: Schema.String },
  success: trustedJson<Participant>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [ParticipantsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) => unwrapEffect(() => api.client().GET("/participants/{id}", { params: { path: { id } } }));
    }),
  );
}

export class SubmissionsQuery extends Query.Service<SubmissionsQuery>()("participants/Submissions", {
  args: { competitionId: Schema.String, participantId: Schema.String },
  success: trustedJson<Array<Submission>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [ParticipantsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ participantId }) =>
        unwrapItemsEffect(() =>
          api.client().GET("/submissions", { params: { query: { participant_id: participantId } } }),
        );
    }),
  );
}

export type CompetitionSubmissionsPreview = {
  readonly items: ReadonlyArray<Submission>;
  readonly total: number;
};

export class CompetitionSubmissionsPreviewQuery extends Query.Service<CompetitionSubmissionsPreviewQuery>()(
  "participants/CompetitionSubmissionsPreview",
  {
    args: { competitionId: Schema.String },
    success: trustedJson<CompetitionSubmissionsPreview>(),
    error: ApiError,
    staleTime: "30 seconds",
    tags: [ParticipantsTag, EventTag],
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId }) =>
        unwrapEffect(() =>
          api.client().GET("/submissions", {
            params: { query: { competition_id: competitionId, limit: "6" } },
          }),
        ).pipe(
          Effect.map((page) => ({
            items: page.items,
            total: page.pagination.total_count,
          })),
        );
    }),
  );
}

export class CreateParticipant extends Command.Service<CreateParticipant>()("participants/Create", {
  args: {
    competitionId: Schema.String,
    body: trustedJson<Omit<BodyOf<"participants.create">, "competition_id">>(),
  },
  success: trustedJson<Participant>(),
  error: ApiError,
  invalidates: () => [ParticipantsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId, body }) =>
        unwrapEffect(() => api.client().POST("/participants", { body: { ...body, competition_id: competitionId } }));
    }),
  );
}

export class UpdateParticipant extends Command.Service<UpdateParticipant>()("participants/Update", {
  args: { competitionId: Schema.String, id: Schema.String, reference: Schema.Number },
  success: trustedJson<Participant>(),
  error: ApiError,
  invalidates: () => [ParticipantsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id, reference }) =>
        unwrapEffect(() => api.client().PATCH("/participants/{id}", { params: { path: { id } }, body: { reference } }));
    }),
  );
}

export class SaveParticipantNote extends Command.Service<SaveParticipantNote>()("participants/SaveNote", {
  args: { competitionId: Schema.String, id: Schema.String, note: Schema.String },
  success: trustedJson<Participant>(),
  error: ApiError,
  invalidates: () => [ParticipantsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id, note }) =>
        unwrapEffect(() => api.client().PATCH("/participants/{id}", { params: { path: { id } }, body: { note } }));
    }),
  );
}

export class DeleteParticipant extends Command.Service<DeleteParticipant>()("participants/Delete", {
  args: { competitionId: Schema.String, id: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: () => [ParticipantsListTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() => api.client().DELETE("/participants/{id}", { params: { path: { id } } })).pipe(Effect.asVoid);
    }),
  );
}

export class ResendParticipantGuestLink extends Command.Service<ResendParticipantGuestLink>()(
  "participants/ResendGuestLink",
  {
    args: { competitionId: Schema.String, id: Schema.String },
    success: Schema.Void,
    error: ApiError,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() => api.client().POST("/participants/{id}/resend-link", { params: { path: { id } } })).pipe(
          Effect.asVoid,
        );
    }),
  );
}

export const ParticipantsLayer = Layer.mergeAll(
  ParticipantsQuery.layer,
  ParticipantQuery.layer,
  SubmissionsQuery.layer,
  CompetitionSubmissionsPreviewQuery.layer,
  CreateParticipant.layer,
  UpdateParticipant.layer,
  SaveParticipantNote.layer,
  DeleteParticipant.layer,
  ResendParticipantGuestLink.layer,
);
