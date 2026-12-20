import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schedule from "effect/Schedule";
import {
  CliApiError,
  type CompetitionItem,
  decodeApiErrorRecord,
  decodeCompetitionList,
  decodeExportList,
  decodeExportWithToken,
  decodeManifestInfo,
  decodeManifestPage,
  decodeOrganizationList,
  decodeUserProfile,
  type ExportLayout,
  type ExportManifestInfo,
  type ExportManifestPage,
  type ExportScope,
  type ExportSummary,
  type ExportWithToken,
  type OrganizationItem,
  type UserProfile,
} from "./schemas.ts";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type CreateExportInput = {
  readonly scope: ExportScope;
  readonly scopeId: string | null;
  readonly layout: ExportLayout;
  readonly anonymize: boolean;
  readonly includeContactSheets: boolean;
  readonly includeMetadataCsv: boolean;
  readonly pageSize?: number | undefined;
};

export type SignInResult = {
  readonly token: string;
  readonly user: UserProfile;
};

const MAX_RETRIES = 3;

const isRetryableError = (error: CliApiError): boolean =>
  error.status === 0 || error.status === 429 || (error.status >= 500 && error.status <= 599);

const describeFailure = (status: number, bodyText: string, mode: "session" | "export" | "auth"): CliApiError => {
  const decoded = decodeApiErrorRecord(bodyText);
  const rawTag = Option.isSome(decoded) ? decoded.value["_tag"] : undefined;
  const rawMessage = Option.isSome(decoded) ? decoded.value["message"] : undefined;
  const tag = Predicate.isString(rawTag) ? rawTag : undefined;
  const serverMessage = Predicate.isString(rawMessage) ? rawMessage : undefined;

  if (mode === "export" && (status === 401 || tag === "ExportTokenInvalid")) {
    return new CliApiError({
      status,
      reason: "Export token is invalid or has been revoked.",
      ...(tag !== undefined && { tag }),
    });
  }

  if (mode === "export" && (status === 410 || tag === "ExportExpired")) {
    return new CliApiError({
      status,
      reason: "This export has expired. Create a new export from Blikka.",
      ...(tag !== undefined && { tag }),
    });
  }

  if (mode === "session" && status === 401) {
    return new CliApiError({
      status,
      reason: 'Session expired or invalid. Run "blikka login" to sign in again.',
      ...(tag !== undefined && { tag }),
    });
  }

  if (tag === "ExportEmpty") {
    return new CliApiError({
      status,
      reason: "No submitted photos match this export selection.",
      tag,
    });
  }

  if (tag === "ExportInvalidScope") {
    return new CliApiError({
      status,
      reason: "Invalid scope. Pass --scope-id when using class, topic, round, or participant scope.",
      tag,
    });
  }

  if (serverMessage && serverMessage.trim().length > 0) {
    return new CliApiError({
      status,
      reason: serverMessage,
      ...(tag !== undefined && { tag }),
    });
  }

  const detail = tag ? `${tag} (HTTP ${status})` : `HTTP ${status}`;

  return new CliApiError({
    status,
    reason: `Blikka API request failed: ${detail}`,
    ...(tag !== undefined && { tag }),
  });
};

const makeBlikkaApi = (fetchImpl: FetchLike, retryBaseDelay: Duration.Input): BlikkaApi["Service"] => {
  const retrySchedule = Schedule.max([Schedule.exponential(retryBaseDelay), Schedule.recurs(MAX_RETRIES)]);

  const requestOnce = Effect.fn("BlikkaApi.requestOnce")(function* (params: {
    readonly url: string;
    readonly method: "GET" | "POST" | "DELETE";
    readonly bearerToken?: string | undefined;
    readonly jsonBody?: string | undefined;
    readonly mode: "session" | "export" | "auth";
  }) {
    const headers = new Headers({
      accept: "application/json",
    });

    if (params.bearerToken !== undefined) {
      headers.set("authorization", `Bearer ${params.bearerToken}`);
    }

    if (params.jsonBody !== undefined) {
      headers.set("content-type", "application/json");
    }

    const response = yield* Effect.tryPromise({
      try: () =>
        fetchImpl(params.url, {
          method: params.method,
          headers,
          ...(params.jsonBody !== undefined && { body: params.jsonBody }),
        }),
      catch: (error) =>
        new CliApiError({
          status: 0,
          reason: `Network error contacting Blikka API: ${Predicate.isError(error) ? error.message : String(error)}`,
        }),
    });

    const text = yield* Effect.tryPromise({
      try: () => response.text(),
      catch: (error) =>
        new CliApiError({
          status: 0,
          reason: `Could not read response body: ${Predicate.isError(error) ? error.message : String(error)}`,
        }),
    });

    if (!response.ok) {
      return yield* describeFailure(response.status, text, params.mode);
    }

    return { response, text };
  });

  const requestWithRetry = Effect.fn("BlikkaApi.request")(function* (params: {
    readonly url: string;
    readonly method: "GET" | "POST" | "DELETE";
    readonly bearerToken?: string | undefined;
    readonly jsonBody?: string | undefined;
    readonly mode: "session" | "export" | "auth";
  }) {
    return yield* requestOnce(params).pipe(
      Effect.retry({
        schedule: retrySchedule,
        while: isRetryableError,
      }),
    );
  });

  const me = Effect.fn("BlikkaApi.me")(function* (apiUrl: string, sessionToken: string) {
    const { text } = yield* requestWithRetry({
      url: `${apiUrl}/users/me`,
      method: "GET",
      bearerToken: sessionToken,
      mode: "session",
    });

    const decoded = decodeUserProfile(text);

    if (Option.isNone(decoded)) {
      return yield* new CliApiError({ status: 500, reason: "Invalid user profile response from Blikka API." });
    }

    return decoded.value;
  });

  const sendEmailOtp = Effect.fn("BlikkaApi.sendEmailOtp")(function* (apiUrl: string, email: string) {
    yield* requestOnce({
      url: `${apiUrl}/auth/email-otp/send-verification-otp`,
      method: "POST",
      jsonBody: JSON.stringify({ email, type: "sign-in" }),
      mode: "auth",
    });
  });

  const signInEmailOtp = Effect.fn("BlikkaApi.signInEmailOtp")(function* (
    apiUrl: string,
    email: string,
    otp: string,
  ): Effect.fn.Return<SignInResult, CliApiError> {
    const { response } = yield* requestOnce({
      url: `${apiUrl}/auth/sign-in/email-otp`,
      method: "POST",
      jsonBody: JSON.stringify({ email, otp }),
      mode: "auth",
    });

    const token = response.headers.get("set-auth-token");

    if (!token || token.trim().length === 0) {
      return yield* new CliApiError({
        status: 500,
        reason: "Sign-in succeeded but the API did not return a bearer session token.",
      });
    }

    const user = yield* me(apiUrl, token);

    return { token, user };
  });

  const signOut = Effect.fn("BlikkaApi.signOut")(function* (apiUrl: string, sessionToken: string) {
    yield* requestOnce({
      url: `${apiUrl}/auth/sign-out`,
      method: "POST",
      bearerToken: sessionToken,
      jsonBody: "{}",
      mode: "session",
    }).pipe(
      Effect.catchIf(
        (error) => error.status === 401,
        () => Effect.void,
      ),
    );
  });

  const listOrganizations = Effect.fn("BlikkaApi.listOrganizations")(function* (apiUrl: string, sessionToken: string) {
    const { text } = yield* requestWithRetry({
      url: `${apiUrl}/organizations?limit=100`,
      method: "GET",
      bearerToken: sessionToken,
      mode: "session",
    });

    const decoded = decodeOrganizationList(text);

    if (Option.isNone(decoded)) {
      return yield* new CliApiError({ status: 500, reason: "Invalid organizations response from Blikka API." });
    }

    return decoded.value.items;
  });

  const listCompetitions = Effect.fn("BlikkaApi.listCompetitions")(function* (
    apiUrl: string,
    sessionToken: string,
    organizationId: string,
  ) {
    const { text } = yield* requestWithRetry({
      url: `${apiUrl}/competitions?organization_id=${encodeURIComponent(organizationId)}&limit=100`,
      method: "GET",
      bearerToken: sessionToken,
      mode: "session",
    });

    const decoded = decodeCompetitionList(text);

    if (Option.isNone(decoded)) {
      return yield* new CliApiError({ status: 500, reason: "Invalid competitions response from Blikka API." });
    }

    return decoded.value.items;
  });

  const listExports = Effect.fn("BlikkaApi.listExports")(function* (
    apiUrl: string,
    sessionToken: string,
    competitionId: string,
  ) {
    const { text } = yield* requestWithRetry({
      url: `${apiUrl}/exports/competitions/${encodeURIComponent(competitionId)}`,
      method: "GET",
      bearerToken: sessionToken,
      mode: "session",
    });

    const decoded = decodeExportList(text);

    if (Option.isNone(decoded)) {
      return yield* new CliApiError({ status: 500, reason: "Invalid exports list response from Blikka API." });
    }

    return decoded.value.items;
  });

  const createExport = Effect.fn("BlikkaApi.createExport")(function* (
    apiUrl: string,
    sessionToken: string,
    competitionId: string,
    input: CreateExportInput,
  ) {
    const payload = {
      scope: input.scope,
      scope_id: input.scopeId,
      layout: input.layout,
      anonymize: input.anonymize,
      include_contact_sheets: input.includeContactSheets,
      include_metadata_csv: input.includeMetadataCsv,
      ...(input.pageSize !== undefined && { page_size: input.pageSize }),
    };

    const { text } = yield* requestOnce({
      url: `${apiUrl}/exports/competitions/${encodeURIComponent(competitionId)}`,
      method: "POST",
      bearerToken: sessionToken,
      jsonBody: JSON.stringify(payload),
      mode: "session",
    });

    const decoded = decodeExportWithToken(text);

    if (Option.isNone(decoded)) {
      return yield* new CliApiError({ status: 500, reason: "Invalid create-export response from Blikka API." });
    }

    return decoded.value;
  });

  const revokeExport = Effect.fn("BlikkaApi.revokeExport")(function* (
    apiUrl: string,
    sessionToken: string,
    exportId: string,
  ) {
    yield* requestOnce({
      url: `${apiUrl}/exports/${encodeURIComponent(exportId)}`,
      method: "DELETE",
      bearerToken: sessionToken,
      mode: "session",
    });
  });

  const currentExport = Effect.fn("BlikkaApi.currentExport")(function* (apiUrl: string, exportToken: string) {
    const { text } = yield* requestWithRetry({
      url: `${apiUrl}/exports/current`,
      method: "GET",
      bearerToken: exportToken,
      mode: "export",
    });

    const decoded = decodeManifestInfo(text);

    if (Option.isNone(decoded)) {
      return yield* new CliApiError({ status: 500, reason: "Received invalid export metadata from Blikka API." });
    }

    return decoded.value;
  });

  const exportPage = Effect.fn("BlikkaApi.exportPage")(function* (
    apiUrl: string,
    exportToken: string,
    pageIndex: number,
  ) {
    const { text } = yield* requestWithRetry({
      url: `${apiUrl}/exports/current/pages/${pageIndex}`,
      method: "GET",
      bearerToken: exportToken,
      mode: "export",
    });

    const decoded = decodeManifestPage(text);

    if (Option.isNone(decoded)) {
      return yield* new CliApiError({
        status: 500,
        reason: `Received invalid manifest page ${pageIndex} from Blikka API.`,
      });
    }

    return decoded.value;
  });

  const fetchObject = Effect.fn("BlikkaApi.fetchObject")(function* (url: string) {
    return yield* Effect.tryPromise({
      try: () => fetchImpl(url),
      catch: (error) =>
        new CliApiError({
          status: 0,
          reason: `Network error downloading object: ${Predicate.isError(error) ? error.message : String(error)}`,
        }),
    });
  });

  return BlikkaApi.of({
    sendEmailOtp,
    signInEmailOtp,
    signOut,
    me,
    listOrganizations,
    listCompetitions,
    listExports,
    createExport,
    revokeExport,
    currentExport,
    exportPage,
    fetchObject,
  });
};

export class BlikkaApi extends Context.Service<
  BlikkaApi,
  {
    readonly sendEmailOtp: (apiUrl: string, email: string) => Effect.Effect<void, CliApiError>;
    readonly signInEmailOtp: (apiUrl: string, email: string, otp: string) => Effect.Effect<SignInResult, CliApiError>;
    readonly signOut: (apiUrl: string, sessionToken: string) => Effect.Effect<void, CliApiError>;
    readonly me: (apiUrl: string, sessionToken: string) => Effect.Effect<UserProfile, CliApiError>;
    readonly listOrganizations: (
      apiUrl: string,
      sessionToken: string,
    ) => Effect.Effect<ReadonlyArray<OrganizationItem>, CliApiError>;
    readonly listCompetitions: (
      apiUrl: string,
      sessionToken: string,
      organizationId: string,
    ) => Effect.Effect<ReadonlyArray<CompetitionItem>, CliApiError>;
    readonly listExports: (
      apiUrl: string,
      sessionToken: string,
      competitionId: string,
    ) => Effect.Effect<ReadonlyArray<ExportSummary>, CliApiError>;
    readonly createExport: (
      apiUrl: string,
      sessionToken: string,
      competitionId: string,
      input: CreateExportInput,
    ) => Effect.Effect<ExportWithToken, CliApiError>;
    readonly revokeExport: (apiUrl: string, sessionToken: string, exportId: string) => Effect.Effect<void, CliApiError>;
    readonly currentExport: (apiUrl: string, exportToken: string) => Effect.Effect<ExportManifestInfo, CliApiError>;
    readonly exportPage: (
      apiUrl: string,
      exportToken: string,
      pageIndex: number,
    ) => Effect.Effect<ExportManifestPage, CliApiError>;
    readonly fetchObject: (url: string) => Effect.Effect<Response, CliApiError>;
  }
>()("blikka/cli/BlikkaApi") {
  static readonly layer = Layer.sync(BlikkaApi, () =>
    makeBlikkaApi((url, init) => fetch(url, init), Duration.millis(250)),
  );

  static readonly fromFetch = (fetchImpl: FetchLike, retryBaseDelay: Duration.Input = Duration.millis(1)) =>
    Layer.sync(BlikkaApi, () => makeBlikkaApi(fetchImpl, retryBaseDelay));
}
