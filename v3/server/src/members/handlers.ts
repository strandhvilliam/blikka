import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import { CurrentUser } from "../auth/CurrentUser.ts";
import { Api } from "../contract.ts";
import { MembersService } from "./service.ts";

export const MembersHandlers = HttpApiBuilder.group(Api, "members", (handlers) =>
  handlers
    .handle("list", ({ query }) =>
      Effect.gen(function* () {
        const members = yield* MembersService;
        const user = yield* CurrentUser;

        return yield* members.list(user, query.organization_id);
      }),
    )
    .handle("get", ({ params }) =>
      Effect.gen(function* () {
        const members = yield* MembersService;
        const user = yield* CurrentUser;

        return yield* members.get(user, params.id);
      }),
    )
    .handle("update", ({ params }) =>
      Effect.gen(function* () {
        const members = yield* MembersService;
        const user = yield* CurrentUser;

        return yield* members.transferOwnership(user, params.id);
      }),
    )
    .handle("remove", ({ params }) =>
      Effect.gen(function* () {
        const members = yield* MembersService;
        const user = yield* CurrentUser;

        return yield* members.remove(user, params.id);
      }),
    ),
);
