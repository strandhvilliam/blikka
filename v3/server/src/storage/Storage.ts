import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export type StoredObject = {
  readonly key: string;
  readonly size: number;
  readonly etag: string;
  readonly contentType: string | undefined;
  readonly uploaded: Date;
};

export type StoredObjectSlice = {
  readonly object: StoredObject;
  readonly bytes: Uint8Array;
};

export type ByteRange = { readonly offset: number; readonly length: number } | { readonly suffix: number };

export type PresignPutOptions = {
  readonly key: string;
  readonly contentType?: string | undefined;
  readonly expiresIn?: number | undefined;
};

export type PresignGetOptions = {
  readonly key: string;
  readonly contentType?: string | undefined;
  readonly contentDisposition?: string | undefined;
  readonly expiresIn?: number | undefined;
};

export type PutOptions = {
  readonly contentType?: string | undefined;
};

const sliceRange = (bytes: Uint8Array, range: ByteRange): Uint8Array => {
  if ("suffix" in range) {
    if (range.suffix <= 0) {
      return new Uint8Array(0);
    }

    const start = Math.max(0, bytes.byteLength - range.suffix);

    return bytes.slice(start);
  }

  const start = Math.max(0, range.offset);
  const end = Math.min(bytes.byteLength, start + Math.max(0, range.length));

  return bytes.slice(start, end);
};

const hashBytes = (bytes: Uint8Array): Effect.Effect<string> =>
  // oxlint-disable-next-line enfect/effect-promise-vs-trypromise -- SHA-256 WebCrypto digest is infallible for a Uint8Array
  Effect.promise(async () => {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await crypto.subtle.digest("SHA-256", copy);

    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  });

type MemoryEntry = {
  readonly bytes: Uint8Array;
  readonly etag: string;
  readonly contentType: string | undefined;
  readonly uploaded: Date;
};

const makeMemoryStorage = (): Storage["Service"] => {
  const objects = new Map<string, MemoryEntry>();

  const presignUrl = (method: "put" | "get", key: string, params: Record<string, string | undefined>) => {
    const encodedKey = key.split("/").map(encodeURIComponent).join("/");
    const url = new URL(`http://storage.test/${method}/${encodedKey}`);

    for (const [name, value] of Object.entries(params)) {
      if (value !== undefined) {
        url.searchParams.set(name, value);
      }
    }

    return url.toString();
  };

  return Storage.of({
    presignPut: (options) =>
      Effect.sync(() =>
        presignUrl("put", options.key, {
          contentType: options.contentType,
          expiresIn: options.expiresIn !== undefined ? String(options.expiresIn) : undefined,
        }),
      ),
    presignGet: (options) =>
      Effect.sync(() =>
        presignUrl("get", options.key, {
          contentType: options.contentType,
          contentDisposition: options.contentDisposition,
          expiresIn: options.expiresIn !== undefined ? String(options.expiresIn) : undefined,
        }),
      ),
    head: (key) =>
      Effect.sync(() => {
        const entry = objects.get(key);

        if (entry === undefined) {
          return null;
        }

        return {
          key,
          size: entry.bytes.byteLength,
          etag: entry.etag,
          contentType: entry.contentType,
          uploaded: entry.uploaded,
        };
      }),
    get: (key) =>
      Effect.sync(() => {
        const entry = objects.get(key);

        return entry === undefined ? null : entry.bytes.slice();
      }),
    getRange: (key, range) =>
      Effect.sync(() => {
        const entry = objects.get(key);

        if (entry === undefined) {
          return null;
        }

        return {
          object: {
            key,
            size: entry.bytes.byteLength,
            etag: entry.etag,
            contentType: entry.contentType,
            uploaded: entry.uploaded,
          },
          bytes: sliceRange(entry.bytes, range),
        };
      }),
    put: Effect.fn("Storage.put")(function* (key: string, body: Uint8Array, options?: PutOptions) {
      const bytes = body.slice();
      const etag = yield* hashBytes(bytes);
      const uploaded = new Date();
      const contentType = options?.contentType;

      objects.set(key, { bytes, etag, contentType, uploaded });

      return {
        key,
        size: bytes.byteLength,
        etag,
        contentType,
        uploaded,
      };
    }),
    remove: (keys) =>
      Effect.sync(() => {
        for (const key of keys) {
          objects.delete(key);
        }
      }),
  });
};

export class Storage extends Context.Service<
  Storage,
  {
    readonly presignPut: (options: PresignPutOptions) => Effect.Effect<string>;
    readonly presignGet: (options: PresignGetOptions) => Effect.Effect<string>;
    readonly head: (key: string) => Effect.Effect<StoredObject | null>;
    readonly get: (key: string) => Effect.Effect<Uint8Array | null>;
    readonly getRange: (key: string, range: ByteRange) => Effect.Effect<StoredObjectSlice | null>;
    readonly put: (key: string, body: Uint8Array, options?: PutOptions) => Effect.Effect<StoredObject>;
    readonly remove: (keys: ReadonlyArray<string>) => Effect.Effect<void>;
  }
>()("blikka/storage/Storage") {
  static readonly memory = () => Layer.sync(Storage, makeMemoryStorage);
}
