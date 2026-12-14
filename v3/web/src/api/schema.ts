import * as Schema from "effect/Schema";

// The Api encodes every response through its HttpApi Schemas; the website trusts that contract
// and carries its generated TypeScript types into Effect UI queries and SSR hydration.
export const trustedJson = <T>(): Schema.Codec<T, T> =>
  // SAFETY: every caller passes a JSON-serializable type from api.gen.ts produced by the Api's HttpApi Schemas.
  Schema.Any as Schema.Codec<T, T>;
