import { expect, test } from "bun:test";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Command from "effect/cli/Command";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { BlikkaApi, type FetchLike } from "./BlikkaApi.ts";
import { blikkaCommand } from "./commands.ts";
import { CredentialsStore } from "./CredentialsStore.ts";
import { formatBytes, formatDuration, resolveSafeTargetPath, UnsafeArchivePathError } from "./paths.ts";
import { pullExport } from "./pull.ts";
import { CLI_VERSION, isCliApiError } from "./schemas.ts";

const makeTempDir = async (): Promise<string> => fs.mkdtemp(path.join(os.tmpdir(), "blikka-cli-test-"));

test("resolveSafeTargetPath accepts clean nested paths and blocks traversal", () => {
  const root = path.resolve("/tmp/blikka-out");
  expect(resolveSafeTargetPath(root, "24h/0001 - Ada/01 - Dawn.jpg")).toBe(
    path.join(root, "24h", "0001 - Ada", "01 - Dawn.jpg"),
  );

  expect(() => resolveSafeTargetPath(root, "../escape.jpg")).toThrow(UnsafeArchivePathError);
  expect(() => resolveSafeTargetPath(root, "/etc/passwd")).toThrow(UnsafeArchivePathError);
  expect(() => resolveSafeTargetPath(root, "a\\b.jpg")).toThrow(UnsafeArchivePathError);
  expect(() => resolveSafeTargetPath(root, "C:file.jpg")).toThrow(UnsafeArchivePathError);
  expect(() => resolveSafeTargetPath(root, "dir/../other.jpg")).toThrow(UnsafeArchivePathError);
  expect(() => resolveSafeTargetPath(root, "")).toThrow(UnsafeArchivePathError);
});

test("formatBytes and formatDuration render readable units", () => {
  expect(formatBytes(0)).toBe("0 B");
  expect(formatBytes(512)).toBe("512 B");
  expect(formatBytes(1024 * 1024 * 5)).toBe("5.0 MB");
  expect(formatDuration(14_000)).toBe("14s");
  expect(formatDuration(125_000)).toBe("2m 05s");
  expect(formatDuration(3_720_000)).toBe("1h 02m");
});

test("CredentialsStore persists per-API sessions with 0600 permissions", async () => {
  const tmpDir = await makeTempDir();
  const storePath = path.join(tmpDir, "credentials.json");

  try {
    const layer = CredentialsStore.layerAt(storePath);

    const stored = await Effect.runPromise(
      Effect.gen(function* () {
        const store = yield* CredentialsStore;

        yield* store.set("http://localhost:1337/", {
          token: "sess-local",
          email: "ada@example.com",
          name: "Ada",
          saved_at: "2026-12-20T12:00:00.000Z",
        });

        yield* store.set("https://api.blikka.se", {
          token: "sess-prod",
          email: "ada@example.com",
          name: "Ada",
          saved_at: "2026-12-20T12:00:00.000Z",
        });

        const local = yield* store.get("http://localhost:1337");
        const prod = yield* store.get("https://api.blikka.se/");
        const removed = yield* store.remove("http://localhost:1337");
        const afterRemove = yield* store.get("http://localhost:1337");

        return { local, prod, removed, afterRemove };
      }).pipe(Effect.provide(layer)),
    );

    expect(Option.isSome(stored.local) ? stored.local.value.token : null).toBe("sess-local");
    expect(Option.isSome(stored.prod) ? stored.prod.value.token : null).toBe("sess-prod");
    expect(stored.removed).toBe(true);
    expect(Option.isNone(stored.afterRemove)).toBe(true);

    const fileStat = await fs.stat(storePath);
    expect(fileStat.mode & 0o777).toBe(0o600);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("pullExport downloads multi-page manifests, resumes cleanly, refreshes expired 403 URLs, and supports dry-run", async () => {
  const tmpDir = await makeTempDir();
  const outDir = path.join(tmpDir, "download");

  try {
    const fileContents = new Map<string, Uint8Array>([
      ["24h/0001 - Ada/01 - Light.jpg", new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])],
      ["24h/0001 - Ada/02 - Shadow.jpg", new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 5, 6, 7, 8, 9, 10])],
      ["submissions.csv", new TextEncoder().encode("archive_path,participant_reference\r\n")],
    ]);

    const entries = Array.from(fileContents.entries());
    const totalBytes = entries.reduce((sum, [, bytes]) => sum + bytes.byteLength, 0);

    let urlVersion = 1;
    let expiredOnce = false;
    let downloadRequests = 0;

    const fakeFetch: FetchLike = async (url, init) => {
      if (url === "http://api.local/exports/current") {
        const auth = new Headers(init?.headers).get("authorization");

        if (auth !== "Bearer blk_exp_valid") {
          return new Response('{"_tag":"ExportTokenInvalid"}', { status: 401 });
        }

        return new Response(
          JSON.stringify({
            id: "exp-1",
            competition_id: "comp-1",
            competition_name: "Stockholm Marathon",
            competition_slug: "stockholm-2026",
            scope: "all",
            scope_id: null,
            layout: "by_participant",
            anonymize: false,
            include_contact_sheets: false,
            include_metadata_csv: true,
            total_files: entries.length,
            total_bytes: totalBytes,
            page_count: 2,
            page_size: 2,
            created_at: "2026-12-20T12:00:00.000Z",
            expires_at: "2026-12-27T12:00:00.000Z",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      if (url === "http://api.local/exports/current/pages/0") {
        const version = urlVersion;
        urlVersion += 1;

        return new Response(
          JSON.stringify({
            page: 0,
            page_count: 2,
            next_page: 1,
            items: entries.slice(0, 2).map(([itemPath, bytes]) => ({
              path: itemPath,
              byte_size: bytes.byteLength,
              content_type: "image/jpeg",
              url: `http://files.local/${encodeURIComponent(itemPath)}?v=${version}`,
            })),
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      if (url === "http://api.local/exports/current/pages/1") {
        return new Response(
          JSON.stringify({
            page: 1,
            page_count: 2,
            next_page: null,
            items: entries.slice(2).map(([itemPath, bytes]) => ({
              path: itemPath,
              byte_size: bytes.byteLength,
              content_type: "text/csv; charset=utf-8",
              url: `http://files.local/${encodeURIComponent(itemPath)}?v=fresh`,
            })),
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      if (url.startsWith("http://files.local/")) {
        downloadRequests += 1;
        const parsed = new URL(url);
        const itemPath = decodeURIComponent(parsed.pathname.slice(1));

        if (itemPath === "24h/0001 - Ada/02 - Shadow.jpg" && !expiredOnce) {
          expiredOnce = true;

          return new Response("Expired", { status: 403 });
        }

        const bytes = fileContents.get(itemPath);

        if (bytes === undefined) {
          return new Response("Not found", { status: 404 });
        }

        return new Response(bytes.slice(), { status: 200 });
      }

      return new Response("Not found", { status: 404 });
    };

    const apiLayer = BlikkaApi.fromFetch(fakeFetch, Duration.millis(1));

    const runPull = (token: string, dryRun: boolean) =>
      Effect.runPromise(
        pullExport({
          apiUrl: "http://api.local",
          token,
          outDir,
          concurrency: 2,
          dryRun,
          retryBaseDelay: Duration.millis(1),
        }).pipe(Effect.provide(apiLayer)),
      );

    const dryResult = await runPull("blk_exp_valid", true);
    expect(dryResult.dryRun).toBe(true);
    expect(dryResult.downloadedFiles).toBe(0);
    expect(await fs.stat(outDir).catch(() => null)).toBeNull();

    const firstPull = await runPull("blk_exp_valid", false);
    expect(firstPull.downloadedFiles).toBe(3);
    expect(firstPull.skippedFiles).toBe(0);
    expect(firstPull.failed).toEqual([]);
    expect(expiredOnce).toBe(true);

    for (const [itemPath, expectedBytes] of entries) {
      const actual = new Uint8Array(await fs.readFile(path.join(outDir, itemPath)));
      expect(Array.from(actual)).toEqual(Array.from(expectedBytes));
    }

    const requestsBeforeResume = downloadRequests;
    const secondPull = await runPull("blk_exp_valid", false);
    expect(secondPull.downloadedFiles).toBe(0);
    expect(secondPull.skippedFiles).toBe(3);
    expect(downloadRequests).toBe(requestsBeforeResume);

    await fs.unlink(path.join(outDir, "submissions.csv"));

    const partialResume = await runPull("blk_exp_valid", false);
    expect(partialResume.downloadedFiles).toBe(1);
    expect(partialResume.skippedFiles).toBe(2);
    expect(partialResume.failed).toEqual([]);

    const invalidStatus = await Effect.runPromise(
      pullExport({
        apiUrl: "http://api.local",
        token: "blk_exp_bad",
        outDir,
        concurrency: 2,
        dryRun: false,
        retryBaseDelay: Duration.millis(1),
      }).pipe(
        Effect.provide(apiLayer),
        Effect.match({
          onSuccess: () => 200,
          onFailure: (error) => (isCliApiError(error) ? error.status : -1),
        }),
      ),
    );

    expect(invalidStatus).toBe(401);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("Effect CLI commands execute login, whoami, events, export create --pull, list, revoke, and logout", async () => {
  const tmpDir = await makeTempDir();
  const outDir = path.join(tmpDir, "pulled");

  try {
    const photoBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 7, 8, 9]);
    let revoked = false;

    const fakeFetch: FetchLike = async (url, init) => {
      const auth = new Headers(init?.headers).get("authorization");

      if (url === "http://api.local/auth/sign-in/email-otp" && init?.method === "POST") {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "set-auth-token": "signed-session-token" },
        });
      }

      if (url === "http://api.local/auth/sign-out" && init?.method === "POST") {
        return new Response("{}", { status: 200 });
      }

      if (url === "http://api.local/users/me") {
        if (auth !== "Bearer signed-session-token") {
          return new Response("{}", { status: 401 });
        }

        return new Response(JSON.stringify({ id: "u-1", email: "ada@example.com", name: "Ada Lovelace" }), {
          status: 200,
        });
      }

      if (url === "http://api.local/organizations?limit=100") {
        return new Response(JSON.stringify({ items: [{ id: "org-1", name: "Photo Club", role: "owner" }] }), {
          status: 200,
        });
      }

      if (url === "http://api.local/competitions?organization_id=org-1&limit=100") {
        return new Response(
          JSON.stringify({
            items: [{ id: "comp-1", organization_id: "org-1", slug: "stockholm-2026", name: "Stockholm Marathon" }],
          }),
          { status: 200 },
        );
      }

      if (url === "http://api.local/exports/competitions/comp-1" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            token: "blk_exp_created",
            export: {
              id: "exp-1",
              competition_id: "comp-1",
              scope: "all",
              scope_id: null,
              layout: "by_participant",
              anonymize: false,
              include_contact_sheets: false,
              include_metadata_csv: false,
              total_files: 1,
              total_bytes: photoBytes.byteLength,
              page_count: 1,
              page_size: 200,
              expires_at: "2026-12-27T12:00:00.000Z",
              revoked_at: null,
              last_accessed_at: null,
              created_at: "2026-12-20T12:00:00.000Z",
            },
          }),
          { status: 201 },
        );
      }

      if (url === "http://api.local/exports/competitions/comp-1" && init?.method === "GET") {
        return new Response(
          JSON.stringify({
            items: revoked
              ? []
              : [
                  {
                    id: "exp-1",
                    competition_id: "comp-1",
                    scope: "all",
                    scope_id: null,
                    layout: "by_participant",
                    anonymize: false,
                    include_contact_sheets: false,
                    include_metadata_csv: false,
                    total_files: 1,
                    total_bytes: photoBytes.byteLength,
                    page_count: 1,
                    page_size: 200,
                    expires_at: "2026-12-27T12:00:00.000Z",
                    revoked_at: null,
                    last_accessed_at: null,
                    created_at: "2026-12-20T12:00:00.000Z",
                  },
                ],
          }),
          { status: 200 },
        );
      }

      if (url === "http://api.local/exports/exp-1" && init?.method === "DELETE") {
        revoked = true;

        return new Response(null, { status: 204 });
      }

      if (url === "http://api.local/exports/current" && auth === "Bearer blk_exp_created") {
        return new Response(
          JSON.stringify({
            id: "exp-1",
            competition_id: "comp-1",
            competition_name: "Stockholm Marathon",
            competition_slug: "stockholm-2026",
            scope: "all",
            scope_id: null,
            layout: "by_participant",
            anonymize: false,
            include_contact_sheets: false,
            include_metadata_csv: false,
            total_files: 1,
            total_bytes: photoBytes.byteLength,
            page_count: 1,
            page_size: 200,
            created_at: "2026-12-20T12:00:00.000Z",
            expires_at: "2026-12-27T12:00:00.000Z",
          }),
          { status: 200 },
        );
      }

      if (url === "http://api.local/exports/current/pages/0" && auth === "Bearer blk_exp_created") {
        return new Response(
          JSON.stringify({
            page: 0,
            page_count: 1,
            next_page: null,
            items: [
              {
                path: "0001 - Ada/01 - Dawn.jpg",
                byte_size: photoBytes.byteLength,
                content_type: "image/jpeg",
                url: "http://files.local/photo1.jpg",
              },
            ],
          }),
          { status: 200 },
        );
      }

      if (url === "http://files.local/photo1.jpg") {
        return new Response(photoBytes.slice(), { status: 200 });
      }

      return new Response("Not found", { status: 404 });
    };

    const credentialsLayer = CredentialsStore.layerAt(path.join(tmpDir, "credentials.json"));

    const testLayer = Layer.mergeAll(
      BlikkaApi.fromFetch(fakeFetch, Duration.millis(1)),
      credentialsLayer,
      NodeServices.layer,
    );

    const runCmd = (args: ReadonlyArray<string>) =>
      Effect.runPromise(
        Command.runWith(blikkaCommand, { version: CLI_VERSION, renderErrors: false })(args).pipe(
          Effect.provide(testLayer),
        ),
      );

    await runCmd(["login", "--api", "http://api.local", "--email", "ada@example.com", "--otp", "123456"]);
    await runCmd(["whoami", "--api", "http://api.local"]);
    await runCmd(["events", "--api", "http://api.local"]);
    await runCmd(["export", "create", "stockholm-2026", "--api", "http://api.local", "--pull", "--out", outDir]);

    const downloaded = new Uint8Array(await fs.readFile(path.join(outDir, "0001 - Ada/01 - Dawn.jpg")));
    expect(Array.from(downloaded)).toEqual(Array.from(photoBytes));

    await runCmd(["export", "list", "stockholm-2026", "--api", "http://api.local"]);
    await runCmd(["export", "revoke", "exp-1", "--api", "http://api.local"]);
    expect(revoked).toBe(true);

    await runCmd(["logout", "--api", "http://api.local"]);

    const afterLogoutTag = await Effect.runPromise(
      Command.runWith(blikkaCommand, { version: CLI_VERSION, renderErrors: false })([
        "whoami",
        "--api",
        "http://api.local",
      ]).pipe(
        Effect.provide(testLayer),
        Effect.match({
          onSuccess: () => "ok",
          onFailure: (error) => error._tag,
        }),
      ),
    );

    expect(afterLogoutTag).toBe("NotLoggedInError");
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("pullExport handles multi-thousand-file paginated manifests with bounded concurrency", async () => {
  const tmpDir = await makeTempDir();
  const outDir = path.join(tmpDir, "large");

  try {
    const totalFiles = 1_000;
    const pageSize = 200;
    const pageCount = totalFiles / pageSize;
    const samplePayload = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);

    let activeFetches = 0;
    let peakConcurrency = 0;

    const fakeFetch: FetchLike = async (url) => {
      if (url === "http://api.local/exports/current") {
        return new Response(
          JSON.stringify({
            id: "exp-large",
            competition_id: "comp-1",
            competition_name: "Large Event",
            competition_slug: "large-event",
            scope: "all",
            scope_id: null,
            layout: "by_participant",
            anonymize: false,
            include_contact_sheets: false,
            include_metadata_csv: false,
            total_files: totalFiles,
            total_bytes: totalFiles * samplePayload.byteLength,
            page_count: pageCount,
            page_size: pageSize,
            created_at: "2026-12-20T12:00:00.000Z",
            expires_at: "2026-12-27T12:00:00.000Z",
          }),
          { status: 200 },
        );
      }

      const pageMatch = url.match(/^http:\/\/api\.local\/exports\/current\/pages\/(\d+)$/);

      if (pageMatch) {
        const pageIndex = Number(pageMatch[1]);
        const start = pageIndex * pageSize;

        const items = Array.from({ length: pageSize }, (_, offset) => {
          const idx = start + offset;
          const participant = String(Math.floor(idx / 10) + 1).padStart(4, "0");
          const topic = String((idx % 10) + 1).padStart(2, "0");

          return {
            path: `${participant}/${topic}.jpg`,
            byte_size: samplePayload.byteLength,
            content_type: "image/jpeg",
            url: `http://files.local/${idx}`,
          };
        });

        return new Response(
          JSON.stringify({
            page: pageIndex,
            page_count: pageCount,
            next_page: pageIndex + 1 < pageCount ? pageIndex + 1 : null,
            items,
          }),
          { status: 200 },
        );
      }

      activeFetches += 1;
      peakConcurrency = Math.max(peakConcurrency, activeFetches);

      try {
        return new Response(samplePayload.slice(), { status: 200 });
      } finally {
        activeFetches -= 1;
      }
    };

    const apiLayer = BlikkaApi.fromFetch(fakeFetch, Duration.millis(1));

    const result = await Effect.runPromise(
      pullExport({
        apiUrl: "http://api.local",
        token: "blk_exp_large",
        outDir,
        concurrency: 12,
        dryRun: false,
        retryBaseDelay: Duration.millis(1),
      }).pipe(Effect.provide(apiLayer)),
    );

    expect(result.downloadedFiles).toBe(totalFiles);
    expect(result.failed).toEqual([]);
    expect(peakConcurrency).toBeLessThanOrEqual(12);

    const resumed = await Effect.runPromise(
      pullExport({
        apiUrl: "http://api.local",
        token: "blk_exp_large",
        outDir,
        concurrency: 12,
        dryRun: false,
        retryBaseDelay: Duration.millis(1),
      }).pipe(Effect.provide(apiLayer)),
    );

    expect(resumed.downloadedFiles).toBe(0);
    expect(resumed.skippedFiles).toBe(totalFiles);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
