import { describe, expect, test } from "bun:test";
import { inspectSponsorLogoBytes } from "./inspectLogo.ts";

const encode = (text: string) => new TextEncoder().encode(text);

describe("sponsors/inspectLogo", () => {
  test("detects PNG, JPEG, WebP, and safe SVG assets", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);

    const svg = encode(
      `<?xml version="1.0" encoding="UTF-8"?><!-- logo --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="100" height="40" fill="#111"/></svg>`,
    );

    expect(inspectSponsorLogoBytes(png)).toBe("image/png");
    expect(inspectSponsorLogoBytes(jpeg)).toBe("image/jpeg");
    expect(inspectSponsorLogoBytes(webp)).toBe("image/webp");
    expect(inspectSponsorLogoBytes(svg)).toBe("image/svg+xml");
  });

  test("rejects unsafe SVGs and non-image payloads", () => {
    const scriptSvg = encode(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`);
    const handlerSvg = encode(`<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect/></svg>`);
    const jsUrlSvg = encode(`<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)">x</a></svg>`);

    const foreignSvg = encode(
      `<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><html></html></foreignObject></svg>`,
    );

    const plainText = encode("hello world, definitely not a logo");

    expect(inspectSponsorLogoBytes(scriptSvg)).toBeNull();
    expect(inspectSponsorLogoBytes(handlerSvg)).toBeNull();
    expect(inspectSponsorLogoBytes(jsUrlSvg)).toBeNull();
    expect(inspectSponsorLogoBytes(foreignSvg)).toBeNull();
    expect(inspectSponsorLogoBytes(plainText)).toBeNull();
  });
});
