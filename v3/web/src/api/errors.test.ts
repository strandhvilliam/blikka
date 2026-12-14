import { describe, expect, test } from "bun:test";
import { ApiError, errorText, isApiError, unwrap, unwrapItems } from "./errors.ts";

const ok = new Response(null, { status: 200 });
const conflict = new Response(null, { status: 409 });
const serverError = new Response(null, { status: 500 });

describe("unwrap", () => {
  test("returns data when the response is ok", async () => {
    expect(await unwrap({ data: { id: "c1" }, response: ok })).toEqual({ id: "c1" });
    expect(await unwrap(Promise.resolve({ data: 42, response: ok }))).toBe(42);
  });

  test("throws an ApiError carrying status and tag when the response fails", async () => {
    // oxlint-disable-next-line anti-slop-effect/no-manual-tagged-construction -- raw JSON error payload from HTTP response fixture
    const error = await unwrap({ error: { _tag: "CompetitionNameTaken" }, response: conflict }).then(
      () => undefined,
      (caught: Error) => caught,
    );

    expect(error).toBeInstanceOf(ApiError);
    expect(isApiError(error, "CompetitionNameTaken")).toBe(true);
    expect(isApiError(error, "BallotNotFound")).toBe(false);
    expect(error instanceof ApiError ? error.status : null).toBe(409);
  });

  test("unwrapItems returns the items array", async () => {
    expect(await unwrapItems({ data: { items: ["a", "b"] }, response: ok })).toEqual(["a", "b"]);
  });
});

describe("errorText", () => {
  test("picks the matching tag message and falls back otherwise", () => {
    // oxlint-disable-next-line anti-slop-effect/no-manual-tagged-construction -- raw JSON error payload from HTTP response fixture
    const taken = ApiError.fromResponse(conflict, { _tag: "CompetitionNameTaken" });
    const untagged = ApiError.fromResponse(serverError);

    expect(errorText(taken, { CompetitionNameTaken: "Already taken." }, "Fallback.")).toBe("Already taken.");
    expect(errorText(taken, { BallotNotFound: "Missing." }, "Fallback.")).toBe("Fallback.");
    expect(errorText(untagged, { CompetitionNameTaken: "Already taken." }, "Fallback.")).toBe("Fallback.");
    expect(errorText(new Error("network"), { CompetitionNameTaken: "Already taken." }, "Fallback.")).toBe("Fallback.");
  });
});
