import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import { LiveCaller } from "../auth/LiveSession.ts";
import { Api } from "../contract.ts";
import { LiveService } from "./service.ts";

export const LiveHandlers = HttpApiBuilder.group(Api, "live", (handlers) =>
  handlers
    .handle("competition", ({ params }) =>
      Effect.gen(function* () {
        const live = yield* LiveService;

        return yield* live.getPublished(params.slug);
      }),
    )
    .handle("register", ({ payload }) =>
      Effect.gen(function* () {
        const live = yield* LiveService;
        const caller = yield* LiveCaller;

        return yield* live.register(caller.user, payload.competition_id, payload);
      }),
    )
    .handle("reference", ({ params }) =>
      Effect.gen(function* () {
        const live = yield* LiveService;

        return yield* live.referenceState(params.id, params.reference);
      }),
    )
    .handle("list", ({ query }) =>
      Effect.gen(function* () {
        const live = yield* LiveService;
        const caller = yield* LiveCaller;

        return yield* live.listOwn(caller, query.competition_id);
      }),
    )
    .handle("get", ({ params }) =>
      Effect.gen(function* () {
        const live = yield* LiveService;
        const caller = yield* LiveCaller;

        return yield* live.requireParticipantOwner(caller, params.id);
      }),
    )
    .handle("topics", ({ query }) =>
      Effect.gen(function* () {
        const live = yield* LiveService;
        const caller = yield* LiveCaller;

        return yield* live.listTopics(caller, query.participant_id);
      }),
    )
    .handle("submit", ({ payload }) =>
      Effect.gen(function* () {
        const live = yield* LiveService;
        const caller = yield* LiveCaller;

        return yield* live.submit(caller, payload.participant_id, payload.topic_id);
      }),
    )
    .handle("update", ({ params, payload }) =>
      Effect.gen(function* () {
        const live = yield* LiveService;
        const caller = yield* LiveCaller;

        return yield* live.update(caller, params.id, payload);
      }),
    )
    .handle("remove", ({ params }) =>
      Effect.gen(function* () {
        const live = yield* LiveService;
        const caller = yield* LiveCaller;

        yield* live.remove(caller, params.id);
      }),
    ),
);
