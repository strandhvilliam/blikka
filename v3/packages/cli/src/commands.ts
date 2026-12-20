import process from "node:process";
import * as Argument from "effect/cli/Argument";
import * as CliError from "effect/cli/CliError";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Prompt from "effect/cli/Prompt";
import * as Config from "effect/Config";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import { BlikkaApi } from "./BlikkaApi.ts";
import { CredentialsStore } from "./CredentialsStore.ts";
import { formatBytes, normalizeApiUrl } from "./paths.ts";
import { createConsoleReporter, pullExport } from "./pull.ts";
import {
  CliApiError,
  type CompetitionItem,
  CompetitionLookupError,
  DEFAULT_API_URL,
  DEFAULT_CONCURRENCY,
  ExportPullFailedError,
  MAX_CONCURRENCY,
  MIN_CONCURRENCY,
  NotLoggedInError,
} from "./schemas.ts";

const apiFlag = Flag.String("api").pipe(
  Flag.withDescription(`Blikka API base URL (default: $BLIKKA_API_URL or ${DEFAULT_API_URL})`),
  Flag.withFallbackConfig(Config.String("BLIKKA_API_URL")),
  Flag.withDefault(DEFAULT_API_URL),
  Flag.mapEffect((raw) => {
    const normalized = normalizeApiUrl(raw);

    if (normalized === null) {
      const reason = `Invalid API URL "${raw}". Expected an http:// or https:// URL.`;

      return Effect.fail(
        new CliError.UserError({ cause: new CliApiError({ status: 0, reason }), userMessage: reason }),
      );
    }

    return Effect.succeed(normalized);
  }),
);

const concurrencyFlag = Flag.Int("concurrency").pipe(
  Flag.withAlias("c"),
  Flag.withDescription(`Parallel file downloads (${MIN_CONCURRENCY}-${MAX_CONCURRENCY})`),
  Flag.withDefault(DEFAULT_CONCURRENCY),
  Flag.mapEffect((value) => {
    if (value < MIN_CONCURRENCY || value > MAX_CONCURRENCY) {
      const reason = `Invalid concurrency "${value}". Expected an integer between ${MIN_CONCURRENCY} and ${MAX_CONCURRENCY}.`;

      return Effect.fail(
        new CliError.UserError({ cause: new CliApiError({ status: 0, reason }), userMessage: reason }),
      );
    }

    return Effect.succeed(value);
  }),
);

const outFlag = Flag.String("out").pipe(
  Flag.withAlias("o"),
  Flag.withDescription("Output directory (defaults to ./<competition-slug>)"),
  Flag.optional,
);

const dryRunFlag = Flag.Boolean("dry-run").pipe(
  Flag.withDescription("Inspect files and total size without writing to disk"),
  Flag.withDefault(false),
);

const skipSpaceCheckFlag = Flag.Boolean("skip-space-check").pipe(
  Flag.withDescription("Skip free disk space preflight check"),
  Flag.withDefault(false),
);

const requireSession = Effect.fn("BlikkaCli.requireSession")(function* (apiUrl: string) {
  const store = yield* CredentialsStore;
  const stored = yield* store.get(apiUrl);

  if (Option.isNone(stored)) {
    return yield* new NotLoggedInError({ apiUrl });
  }

  return stored.value;
});

const listAllCompetitions = Effect.fn("BlikkaCli.listAllCompetitions")(function* (
  apiUrl: string,
  sessionToken: string,
) {
  const api = yield* BlikkaApi;
  const orgs = yield* api.listOrganizations(apiUrl, sessionToken);

  const grouped = yield* Effect.forEach(
    orgs,
    (org) =>
      api
        .listCompetitions(apiUrl, sessionToken, org.id)
        .pipe(Effect.map((competitions) => competitions.map((competition) => ({ org, competition })))),
    { concurrency: 4 },
  );

  return grouped.flat();
});

const resolveCompetition = Effect.fn("BlikkaCli.resolveCompetition")(function* (
  apiUrl: string,
  sessionToken: string,
  query: string,
): Effect.fn.Return<CompetitionItem, CliApiError | CompetitionLookupError, BlikkaApi> {
  const all = yield* listAllCompetitions(apiUrl, sessionToken);
  const needle = query.trim();
  const byId = all.find((entry) => entry.competition.id === needle);

  if (byId !== undefined) {
    return byId.competition;
  }

  const lower = needle.toLowerCase();
  const bySlug = all.filter((entry) => entry.competition.slug.toLowerCase() === lower);

  if (bySlug.length === 1 && bySlug[0] !== undefined) {
    return bySlug[0].competition;
  }

  if (bySlug.length > 1) {
    return yield* new CompetitionLookupError({
      query,
      reason: `Multiple events match "${query}". Pass the competition UUID instead (run "blikka events" to list IDs).`,
    });
  }

  return yield* new CompetitionLookupError({
    query,
    reason: `No event found matching "${query}". Run "blikka events" to see accessible events.`,
  });
});

const formatPullCommandHint = (token: string, slug: string, apiUrl: string): string => {
  const apiPart = apiUrl !== DEFAULT_API_URL ? ` --api ${apiUrl}` : "";

  return `blikka export pull ${token} --out ./${slug}${apiPart}`;
};

const loginCommand = Command.make(
  "login",
  {
    api: apiFlag,
    email: Flag.String("email").pipe(Flag.withDescription("Account email address"), Flag.optional),
    otp: Flag.String("otp").pipe(Flag.withDescription("6-digit email sign-in code"), Flag.optional),
  },
  ({ api: apiUrl, email: emailOption, otp: otpOption }) =>
    Effect.gen(function* () {
      const api = yield* BlikkaApi;
      const store = yield* CredentialsStore;

      const rawEmail = Option.isSome(emailOption)
        ? emailOption.value
        : yield* Prompt.run(Prompt.String({ message: "Email address" }));

      const email = rawEmail.trim();

      if (email.length === 0 || !email.includes("@")) {
        return yield* new CliApiError({ status: 0, reason: "Enter a valid email address." });
      }

      if (Option.isNone(otpOption)) {
        yield* api.sendEmailOtp(apiUrl, email);
        yield* Console.log(`Sent a 6-digit sign-in code to ${email}.`);
      }

      const rawOtp = Option.isSome(otpOption)
        ? otpOption.value
        : yield* Prompt.run(Prompt.String({ message: "6-digit code" }));

      const otp = rawOtp.trim();

      if (otp.length === 0) {
        return yield* new CliApiError({ status: 0, reason: "Sign-in code cannot be empty." });
      }

      const { token, user } = yield* api.signInEmailOtp(apiUrl, email, otp);

      yield* store.set(apiUrl, {
        token,
        email: user.email,
        name: user.name,
        saved_at: new Date().toISOString(),
      });

      yield* Console.log(`Signed in as ${user.name} (${user.email}) for ${apiUrl}.`);
    }),
).pipe(Command.withDescription("Sign in to Blikka using an email verification code"));

const logoutCommand = Command.make("logout", { api: apiFlag }, ({ api: apiUrl }) =>
  Effect.gen(function* () {
    const api = yield* BlikkaApi;
    const store = yield* CredentialsStore;
    const stored = yield* store.get(apiUrl);

    if (Option.isNone(stored)) {
      yield* Console.log(`Not signed in for ${apiUrl}.`);

      return;
    }

    yield* api.signOut(apiUrl, stored.value.token).pipe(Effect.ignore);
    yield* store.remove(apiUrl);
    yield* Console.log(`Signed out from ${apiUrl}.`);
  }),
).pipe(Command.withDescription("Sign out and remove saved credentials for the target API"));

const whoamiCommand = Command.make("whoami", { api: apiFlag }, ({ api: apiUrl }) =>
  Effect.gen(function* () {
    const api = yield* BlikkaApi;
    const session = yield* requireSession(apiUrl);
    const user = yield* api.me(apiUrl, session.token);

    yield* Console.log(`${user.name} <${user.email}> (${apiUrl})`);
  }),
).pipe(Command.withDescription("Show the currently signed-in Blikka account"));

const eventsCommand = Command.make("events", { api: apiFlag }, ({ api: apiUrl }) =>
  Effect.gen(function* () {
    const session = yield* requireSession(apiUrl);
    const entries = yield* listAllCompetitions(apiUrl, session.token);

    if (entries.length === 0) {
      yield* Console.log("No events found.");

      return;
    }

    yield* Effect.forEach(
      entries,
      ({ org, competition }) =>
        Console.log(`${competition.slug}  ${competition.name}  [${org.name}]  (${competition.id})`),
      { concurrency: 1, discard: true },
    );
  }),
).pipe(Command.withDescription("List accessible events and their slugs/IDs"));

const exportPullCommand = Command.make(
  "pull",
  {
    api: apiFlag,
    token: Argument.String("token").pipe(
      Argument.withDescription("Scoped export token (blk_exp_...), or set BLIKKA_EXPORT_TOKEN"),
      Argument.withFallbackConfig(Config.Redacted("BLIKKA_EXPORT_TOKEN").pipe(Config.map(Redacted.value))),
    ),
    out: outFlag,
    concurrency: concurrencyFlag,
    dryRun: dryRunFlag,
    skipSpaceCheck: skipSpaceCheckFlag,
  },
  ({ api: apiUrl, token, out, concurrency, dryRun, skipSpaceCheck }) =>
    Effect.gen(function* () {
      const result = yield* pullExport({
        apiUrl,
        token,
        outDir: Option.getOrUndefined(out),
        concurrency,
        dryRun,
        skipSpaceCheck,
        reporter: createConsoleReporter(process.stdout, process.stderr),
      });

      if (result.failed.length > 0) {
        return yield* new ExportPullFailedError({ failedCount: result.failed.length });
      }
    }),
).pipe(Command.withDescription("Download an export using a scoped blk_exp_ token (no login required)"));

const exportCreateCommand = Command.make(
  "create",
  {
    api: apiFlag,
    competition: Argument.String("competition").pipe(Argument.withDescription("Event slug or competition UUID")),
    scope: Flag.Literals("scope", ["all", "class", "topic", "round", "participant"]).pipe(
      Flag.withDescription("Export scope"),
      Flag.withDefault("all"),
    ),
    scopeId: Flag.String("scope-id").pipe(
      Flag.withDescription("UUID for class, topic, round, or participant scope"),
      Flag.optional,
    ),
    layout: Flag.Literals("layout", ["by_participant", "by_topic"]).pipe(
      Flag.withDescription("Folder organization"),
      Flag.withDefault("by_participant"),
    ),
    anonymize: Flag.Boolean("anonymize").pipe(
      Flag.withDescription("Omit participant names and emails from paths and CSV"),
      Flag.withDefault(false),
    ),
    contactSheets: Flag.Boolean("contact-sheets").pipe(
      Flag.withDescription("Include ready PDF contact sheets"),
      Flag.withDefault(false),
    ),
    noCsv: Flag.Boolean("no-csv").pipe(
      Flag.withDescription("Exclude submissions.csv metadata file"),
      Flag.withDefault(false),
    ),
    pull: Flag.Boolean("pull").pipe(
      Flag.withDescription("Immediately pull the export after creating it"),
      Flag.withDefault(false),
    ),
    out: outFlag,
    concurrency: concurrencyFlag,
    dryRun: dryRunFlag,
    skipSpaceCheck: skipSpaceCheckFlag,
  },
  ({
    api: apiUrl,
    competition: competitionRef,
    scope,
    scopeId,
    layout,
    anonymize,
    contactSheets,
    noCsv,
    pull,
    out,
    concurrency,
    dryRun,
    skipSpaceCheck,
  }) =>
    Effect.gen(function* () {
      const api = yield* BlikkaApi;
      const session = yield* requireSession(apiUrl);
      const competition = yield* resolveCompetition(apiUrl, session.token, competitionRef);

      const created = yield* api.createExport(apiUrl, session.token, competition.id, {
        scope,
        scopeId: Option.getOrNull(scopeId),
        layout,
        anonymize,
        includeContactSheets: contactSheets,
        includeMetadataCsv: !noCsv,
      });

      yield* Console.log(
        `Created export ${created.export.id} (${created.export.total_files.toLocaleString()} files, ${formatBytes(created.export.total_bytes)})`,
      );
      yield* Console.log(`Token: ${created.token}`);
      yield* Console.log(`Pull:  ${formatPullCommandHint(created.token, competition.slug, apiUrl)}`);

      if (pull) {
        const result = yield* pullExport({
          apiUrl,
          token: created.token,
          outDir: Option.getOrUndefined(out),
          concurrency,
          dryRun,
          skipSpaceCheck,
          reporter: createConsoleReporter(process.stdout, process.stderr),
        });

        if (result.failed.length > 0) {
          return yield* new ExportPullFailedError({ failedCount: result.failed.length });
        }
      }
    }),
).pipe(Command.withDescription("Create a new frozen export snapshot and mint a scoped token"));

const exportListCommand = Command.make(
  "list",
  {
    api: apiFlag,
    competition: Argument.String("competition").pipe(Argument.withDescription("Event slug or competition UUID")),
  },
  ({ api: apiUrl, competition: competitionRef }) =>
    Effect.gen(function* () {
      const api = yield* BlikkaApi;
      const session = yield* requireSession(apiUrl);
      const competition = yield* resolveCompetition(apiUrl, session.token, competitionRef);
      const items = yield* api.listExports(apiUrl, session.token, competition.id);

      if (items.length === 0) {
        yield* Console.log(`No active exports for ${competition.name}.`);

        return;
      }

      yield* Effect.forEach(
        items,
        (item) => {
          const anon = item.anonymize ? " anonymized" : "";

          return Console.log(
            `${item.id}  ${item.scope}  ${item.layout}${anon}  ${item.total_files} files (${formatBytes(item.total_bytes)})  expires ${item.expires_at}`,
          );
        },
        { concurrency: 1, discard: true },
      );
    }),
).pipe(Command.withDescription("List active exports for an event"));

const exportRevokeCommand = Command.make(
  "revoke",
  {
    api: apiFlag,
    exportId: Argument.String("export-id").pipe(Argument.withDescription("Export UUID to revoke")),
  },
  ({ api: apiUrl, exportId }) =>
    Effect.gen(function* () {
      const api = yield* BlikkaApi;
      const session = yield* requireSession(apiUrl);

      yield* api.revokeExport(apiUrl, session.token, exportId);
      yield* Console.log(`Revoked export ${exportId}.`);
    }),
).pipe(Command.withDescription("Revoke an export token and delete its manifest"));

const exportCommand = Command.make("export").pipe(
  Command.withDescription("Create, list, pull, and revoke event photo exports"),
  Command.withSubcommands([exportCreateCommand, exportListCommand, exportPullCommand, exportRevokeCommand]),
);

export const blikkaCommand = Command.make("blikka").pipe(
  Command.withDescription("Blikka command-line tool for managing and downloading event photo exports"),
  Command.withSubcommands([loginCommand, logoutCommand, whoamiCommand, eventsCommand, exportCommand]),
);
