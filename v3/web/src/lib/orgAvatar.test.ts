import { describe, expect, it } from "bun:test";
import * as Effect from "effect/Effect";
import { detectOrgAvatarInputType, MAX_ORG_AVATAR_BYTES, prepareOrgAvatarFile } from "./orgAvatar.ts";

describe("orgAvatar", () => {
  it("detects supported MIME types and filename fallbacks", () => {
    expect(detectOrgAvatarInputType(new File(["png"], "avatar.bin", { type: "image/png" }))).toBe("image/png");
    expect(detectOrgAvatarInputType(new File(["webp"], "avatar.bin", { type: "image/webp" }))).toBe("image/webp");
    expect(detectOrgAvatarInputType(new File(["jpg"], "avatar.bin", { type: "image/jpeg" }))).toBe("image/jpeg");
    expect(detectOrgAvatarInputType(new File(["jpg"], "avatar.bin", { type: "image/jpg" }))).toBe("image/jpeg");
    expect(detectOrgAvatarInputType(new File(["<svg/>"], "mark.bin", { type: "image/svg+xml" }))).toBe("image/svg+xml");

    expect(detectOrgAvatarInputType(new File(["png"], "CLUB.PNG", { type: "" }))).toBe("image/png");
    expect(detectOrgAvatarInputType(new File(["jpg"], "club.jpeg", { type: "" }))).toBe("image/jpeg");
    expect(detectOrgAvatarInputType(new File(["<svg/>"], "club.svg", { type: "" }))).toBe("image/svg+xml");
    expect(detectOrgAvatarInputType(new File(["gif"], "anim.gif", { type: "image/gif" }))).toBeNull();
  });

  it("rejects unsupported and oversized files before upload", async () => {
    const unsupported = await Effect.runPromise(
      Effect.flip(prepareOrgAvatarFile(new File(["gif"], "anim.gif", { type: "image/gif" }))),
    );

    expect(unsupported.reason).toBe("unsupported");

    const huge = new File([new Uint8Array(MAX_ORG_AVATAR_BYTES + 1)], "huge.png", { type: "image/png" });
    const tooLarge = await Effect.runPromise(Effect.flip(prepareOrgAvatarFile(huge)));
    expect(tooLarge.reason).toBe("too_large");

    const valid = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "club.png", { type: "image/png" });
    const prepared = await Effect.runPromise(prepareOrgAvatarFile(valid));
    expect(prepared.contentType).toBe("image/png");
    expect(prepared.file).toBe(valid);
  });
});
