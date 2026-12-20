import * as Effect from "effect/Effect";

export const PLATFORM_TERMS_VERSION = "2026-12-21";

const toHex = (bytes: ArrayBuffer): string =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");

export const hashTermsContent = (contentEn: string, contentSv: string): Effect.Effect<string> =>
  // oxlint-disable-next-line enfect/effect-promise-vs-trypromise -- SHA-256 WebCrypto digest is infallible for UTF-8 strings
  Effect.promise(async () => {
    const payload = `${contentEn}\u0000${contentSv}`;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));

    return toHex(digest);
  });
