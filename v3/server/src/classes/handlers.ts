import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import { CurrentUser } from "../auth/CurrentUser.ts";
import { Api } from "../contract.ts";
import { ClassesService } from "./service.ts";

export const ClassesHandlers = HttpApiBuilder.group(Api, "classes", (handlers) =>
  handlers
    .handle("list", ({ query }) =>
      Effect.gen(function* () {
        const classes = yield* ClassesService;
        const user = yield* CurrentUser;

        return yield* classes.list(user, query.competition_id);
      }),
    )
    .handle("create", ({ payload }) =>
      Effect.gen(function* () {
        const classes = yield* ClassesService;
        const user = yield* CurrentUser;

        return yield* classes.create(user, payload);
      }),
    )
    .handle("update", ({ params, payload }) =>
      Effect.gen(function* () {
        const classes = yield* ClassesService;
        const user = yield* CurrentUser;

        return yield* classes.update(user, params.id, payload);
      }),
    )
    .handle("remove", ({ params }) =>
      Effect.gen(function* () {
        const classes = yield* ClassesService;
        const user = yield* CurrentUser;

        return yield* classes.remove(user, params.id);
      }),
    ),
);
