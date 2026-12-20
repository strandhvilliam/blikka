import { describe, expect, test } from "bun:test";
import { contactSheetFilename, contactSheetObjectKey, formatReferenceNumber } from "./format.ts";

describe("contactSheets/format", () => {
  test("formats participant references with prefix and zero-padding", () => {
    expect(formatReferenceNumber({ referencePrefix: "SFM", referenceDigits: 4 }, 42)).toBe("SFM-0042");
    expect(formatReferenceNumber({ referencePrefix: null, referenceDigits: 3 }, 7)).toBe("007");
    expect(formatReferenceNumber({ referencePrefix: null, referenceDigits: null }, 19)).toBe("19");
  });

  test("builds safe object keys and download filenames", () => {
    expect(contactSheetObjectKey("comp-1", "part-1", "a3", "sheet-1")).toBe(
      "contact-sheets/comp-1/part-1/a3-sheet-1.pdf",
    );
    expect(contactSheetFilename("stockholm-fotomaraton", "SFM-0042", "classic")).toBe(
      "stockholm-fotomaraton-SFM-0042-contact-sheet-classic.pdf",
    );
    expect(contactSheetFilename("stockholm-fotomaraton", "SFM-0042", "305x425")).toBe(
      "stockholm-fotomaraton-SFM-0042-contact-sheet-305x425.pdf",
    );
  });
});
