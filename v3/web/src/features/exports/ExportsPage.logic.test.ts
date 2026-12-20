import { expect, test } from "bun:test";
import { buildCliPullCommand, describeExportScope, formatExportBytes, isExportExpired } from "./ExportsPage.logic.ts";

test("formatExportBytes renders readable byte sizes", () => {
  expect(formatExportBytes(0)).toBe("0 B");
  expect(formatExportBytes(840)).toBe("840 B");
  expect(formatExportBytes(1024 * 1024 * 25)).toBe("25.0 MB");
  expect(formatExportBytes(1024 ** 3 * 114.2)).toBe("114.2 GB");
});

test("buildCliPullCommand omits default production API URL and includes custom API URLs", () => {
  expect(
    buildCliPullCommand({
      token: "blk_exp_123",
      competitionSlug: "stockholm-2026",
      apiUrl: "https://api.blikka.se",
    }),
  ).toBe("npx @blikka/cli export pull blk_exp_123 --out ./stockholm-2026");

  expect(
    buildCliPullCommand({
      token: "blk_exp_123",
      competitionSlug: "stockholm-2026",
      apiUrl: "http://localhost:8787/",
    }),
  ).toBe("npx @blikka/cli export pull blk_exp_123 --out ./stockholm-2026 --api http://localhost:8787");
});

test("describeExportScope resolves names for class, topic, and round scopes", () => {
  const lookups = {
    classes: [{ id: "c1", name: "24h" }],
    topics: [{ id: "t1", name: "Morning Light", position: 1 }],
    rounds: [{ id: "r1", name: "Final Jury" }],
  };

  expect(describeExportScope({ scope: "all", scope_id: null }, lookups)).toBe("All photos");
  expect(describeExportScope({ scope: "class", scope_id: "c1" }, lookups)).toBe("Class: 24h");
  expect(describeExportScope({ scope: "topic", scope_id: "t1" }, lookups)).toBe("Topic 01: Morning Light");
  expect(describeExportScope({ scope: "round", scope_id: "r1" }, lookups)).toBe("Round: Final Jury");
});

test("isExportExpired checks timestamp against current time", () => {
  expect(isExportExpired({ expires_at: "2026-12-20T12:00:00.000Z" }, Date.parse("2026-12-20T13:00:00.000Z"))).toBe(
    true,
  );
  expect(isExportExpired({ expires_at: "2026-12-27T12:00:00.000Z" }, Date.parse("2026-12-20T13:00:00.000Z"))).toBe(
    false,
  );
});
