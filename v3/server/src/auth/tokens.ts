import * as Effect from "effect/Effect";

const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

export const newToken = (prefix: string) => prefix + hex(crypto.getRandomValues(new Uint8Array(32)));

export const hashToken = async (token: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));

  return hex(digest);
};

export const hashTokenEffect = (token: string): Effect.Effect<string> =>
  // oxlint-disable-next-line enfect/effect-promise-vs-trypromise -- SHA-256 WebCrypto digest is infallible for UTF-8 strings
  Effect.promise(() => hashToken(token));
