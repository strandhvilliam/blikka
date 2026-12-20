import { describe, expect, it } from "bun:test";
import { detectSponsorLogoContentType, displayHost, normalizeWebsiteUrl, validateWebsiteUrl } from "./sponsorLogo.ts";

describe("sponsorLogo helpers", () => {
  it("detects supported sponsor logo MIME types and filename fallbacks", () => {
    expect(detectSponsorLogoContentType(new File(["<svg/>"], "logo.bin", { type: "image/svg+xml" }))).toBe(
      "image/svg+xml",
    );
    expect(detectSponsorLogoContentType(new File(["png"], "logo.png", { type: "image/png" }))).toBe("image/png");
    expect(detectSponsorLogoContentType(new File(["webp"], "logo.webp", { type: "image/webp" }))).toBe("image/webp");
    expect(detectSponsorLogoContentType(new File(["jpg"], "logo.jpg", { type: "image/jpg" }))).toBe("image/jpeg");

    // Browser sometimes leaves File.type empty for .svg / .webp
    expect(detectSponsorLogoContentType(new File(["<svg/>"], "FUJI.SVG", { type: "" }))).toBe("image/svg+xml");
    expect(detectSponsorLogoContentType(new File(["jpg"], "photo.JPEG", { type: "" }))).toBe("image/jpeg");
    expect(detectSponsorLogoContentType(new File(["gif"], "anim.gif", { type: "image/gif" }))).toBeNull();
    expect(detectSponsorLogoContentType(new File(["pdf"], "brand.pdf", { type: "application/pdf" }))).toBeNull();
  });

  it("normalizes and validates website URLs", () => {
    expect(normalizeWebsiteUrl("   ")).toBeNull();
    expect(normalizeWebsiteUrl("fujifilm.com")).toBe("https://fujifilm.com");
    expect(normalizeWebsiteUrl("http://example.org/events")).toBe("http://example.org/events");
    expect(normalizeWebsiteUrl("ftp://example.org")).toBe("ftp://example.org");

    expect(validateWebsiteUrl("")).toEqual({ ok: true, url: null });
    expect(validateWebsiteUrl("fujifilm.com/se")).toEqual({ ok: true, url: "https://fujifilm.com/se" });
    expect(validateWebsiteUrl("https://scandinavianphoto.se")).toEqual({
      ok: true,
      url: "https://scandinavianphoto.se",
    });

    const jsUrl = validateWebsiteUrl("javascript:alert(1)");
    expect(jsUrl.ok).toBe(false);

    const ftpUrl = validateWebsiteUrl("ftp://example.com");
    expect(ftpUrl.ok).toBe(false);

    const broken = validateWebsiteUrl("https://not a valid url");
    expect(broken.ok).toBe(false);
  });

  it("formats display host without www prefix", () => {
    expect(displayHost("https://www.fujifilm.com/se")).toBe("fujifilm.com");
    expect(displayHost("https://scandinavianphoto.se")).toBe("scandinavianphoto.se");
    expect(displayHost("not-a-url")).toBe("not-a-url");
  });
});
