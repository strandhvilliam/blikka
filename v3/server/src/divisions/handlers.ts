import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import { CurrentUser } from "../auth/CurrentUser.ts";
import { Api } from "../contract.ts";
import { DivisionsService } from "./service.ts";

export const DivisionsHandlers = HttpApiBuilder.group(Api, "divisions", (handlers) =>
  handlers
    .handle("list", ({ query }) =>
      Effect.gen(function* () {
        const divisions = yield* DivisionsService;
        const user = yield* CurrentUser;

        return yield* divisions.list(user, query.competition_id);
      }),
    )
    .handle("create", ({ payload }) =>
      Effect.gen(function* () {
        const divisions = yield* DivisionsService;
        const user = yield* CurrentUser;

        return yield* divisions.create(user, payload);
      }),
    )
    .handle("update", ({ params, payload }) =>
      Effect.gen(function* () {
        const divisions = yield* DivisionsService;
        const user = yield* CurrentUser;

        return yield* divisions.update(user, params.id, payload);
      }),
    )
    .handle("remove", ({ params }) =>
      Effect.gen(function* () {
        const divisions = yield* DivisionsService;
        const user = yield* CurrentUser;

        return yield* divisions.remove(user, params.id);
      }),
    ),
);
