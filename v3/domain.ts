import { Stage } from "alchemy/Stage";
import * as Effect from "effect/Effect";

const getProductionDomain = (): string | undefined => undefined;

export const Hostnames = Effect.gen(function* () {
  const stage = yield* Stage;
  const productionDomain = getProductionDomain();

  if (stage !== "prod" || productionDomain === undefined) {
    return undefined;
  }

  return { website: productionDomain, api: `api.${productionDomain}` };
});
