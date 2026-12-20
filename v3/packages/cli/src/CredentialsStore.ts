import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import process from "node:process";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import {
  CredentialsStoreError,
  decodeCredentialsFile,
  encodeCredentialsFile,
  type StoredCredential,
} from "./schemas.ts";

const normalizeKey = (apiUrl: string): string => apiUrl.trim().replace(/\/+$/, "");

const defaultCredentialsPath = (): string => {
  const overrideDir = process.env["BLIKKA_CONFIG_DIR"];

  if (overrideDir && overrideDir.trim().length > 0) {
    return path.join(overrideDir.trim(), "credentials.json");
  }

  const xdgConfig = process.env["XDG_CONFIG_HOME"];
  const baseDir = xdgConfig && xdgConfig.trim().length > 0 ? xdgConfig.trim() : path.join(os.homedir(), ".config");

  return path.join(baseDir, "blikka", "credentials.json");
};

const readSessionsFile = (filePath: string): Effect.Effect<Record<string, StoredCredential>, CredentialsStoreError> =>
  Effect.tryPromise({
    try: async () => {
      try {
        const raw = await fs.readFile(filePath, "utf8");
        const decoded = decodeCredentialsFile(raw);

        return Option.isSome(decoded) ? { ...decoded.value.sessions } : {};
      } catch {
        return {};
      }
    },
    catch: (error) =>
      new CredentialsStoreError({
        reason: `Could not read credentials at ${filePath}: ${Predicate.isError(error) ? error.message : String(error)}`,
      }),
  });

const writeSessionsFile = (
  filePath: string,
  sessions: Readonly<Record<string, StoredCredential>>,
): Effect.Effect<void, CredentialsStoreError> =>
  Effect.tryPromise({
    try: async () => {
      await fs.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
      const payload = encodeCredentialsFile({ sessions });
      await fs.writeFile(filePath, `${payload}\n`, { encoding: "utf8", mode: 0o600 });
      await fs.chmod(filePath, 0o600);
    },
    catch: (error) =>
      new CredentialsStoreError({
        reason: `Could not save credentials to ${filePath}: ${Predicate.isError(error) ? error.message : String(error)}`,
      }),
  });

export class CredentialsStore extends Context.Service<
  CredentialsStore,
  {
    readonly get: (apiUrl: string) => Effect.Effect<Option.Option<StoredCredential>, CredentialsStoreError>;
    readonly set: (apiUrl: string, credential: StoredCredential) => Effect.Effect<void, CredentialsStoreError>;
    readonly remove: (apiUrl: string) => Effect.Effect<boolean, CredentialsStoreError>;
  }
>()("blikka/cli/CredentialsStore") {
  static readonly layerAt = (filePath: string) =>
    Layer.sync(CredentialsStore, () => {
      const get = Effect.fn("CredentialsStore.get")(function* (apiUrl: string) {
        const sessions = yield* readSessionsFile(filePath);
        const entry = sessions[normalizeKey(apiUrl)];

        return entry !== undefined ? Option.some(entry) : Option.none();
      });

      const set = Effect.fn("CredentialsStore.set")(function* (apiUrl: string, credential: StoredCredential) {
        const sessions = yield* readSessionsFile(filePath);

        const next = {
          ...sessions,
          [normalizeKey(apiUrl)]: credential,
        };

        yield* writeSessionsFile(filePath, next);
      });

      const remove = Effect.fn("CredentialsStore.remove")(function* (apiUrl: string) {
        const key = normalizeKey(apiUrl);
        const sessions = yield* readSessionsFile(filePath);

        if (!(key in sessions)) {
          return false;
        }

        const next: Record<string, StoredCredential> = {};

        for (const [entryKey, entryValue] of Object.entries(sessions)) {
          if (entryKey !== key) {
            next[entryKey] = entryValue;
          }
        }

        yield* writeSessionsFile(filePath, next);

        return true;
      });

      return CredentialsStore.of({ get, set, remove });
    });

  static readonly layer = Layer.unwrap(Effect.sync(() => CredentialsStore.layerAt(defaultCredentialsPath())));

  static readonly memory = (initial?: Readonly<Record<string, StoredCredential>>) =>
    Layer.sync(CredentialsStore, () => {
      const store = new Map<string, StoredCredential>();

      if (initial) {
        for (const [key, value] of Object.entries(initial)) {
          store.set(normalizeKey(key), value);
        }
      }

      return CredentialsStore.of({
        get: (apiUrl: string) =>
          Effect.sync(() => {
            const entry = store.get(normalizeKey(apiUrl));

            return entry !== undefined ? Option.some(entry) : Option.none();
          }),
        set: (apiUrl: string, credential: StoredCredential) =>
          Effect.sync(() => {
            store.set(normalizeKey(apiUrl), credential);
          }),
        remove: (apiUrl: string) => Effect.sync(() => store.delete(normalizeKey(apiUrl))),
      });
    });
}
