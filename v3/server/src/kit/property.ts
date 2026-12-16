import * as Arbitrary from "effect/Arbitrary";
import * as Effect from "effect/Effect";
import type * as Schema from "effect/Schema";

const DEFAULT_OPTIONS: Arbitrary.CheckOptions = {
  runs: 100,
  seed: "blikka-v3-property",
};

export const checkArbitrary = async <A>(
  arbitrary: Arbitrary.Arbitrary<A>,
  predicate: (value: A) => boolean,
  options?: Arbitrary.CheckOptions,
): Promise<void> => {
  const result = await Effect.runPromise(
    Arbitrary.checkEffect(arbitrary, predicate, {
      ...DEFAULT_OPTIONS,
      ...options,
    }),
  );

  const failure = Arbitrary.formatCheckFailure(result);

  if (failure !== undefined) {
    throw new Error(failure);
  }
};

export const checkSchema = <S extends Schema.Constraint>(
  schema: S,
  predicate: (value: S["Type"]) => boolean,
  options?: Arbitrary.CheckOptions,
): Promise<void> => checkArbitrary(Arbitrary.schema(schema), predicate, options);
