import * as Schema from "effect/Schema";
import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as OpenApi from "effect/http-api/OpenApi";
import { Authenticated } from "./auth/Authenticated.ts";
import { BallotsApi } from "./ballots/endpoints.ts";
import { ClassesApi } from "./classes/endpoints.ts";
import { CompetitionsApi } from "./competitions/endpoints.ts";
import { ContactSheetsApi, LiveContactSheetsApi } from "./contactSheets/endpoints.ts";
import { DivisionsApi } from "./divisions/endpoints.ts";
import { ExportPullApi, ExportsApi } from "./exports/endpoints.ts";
import { InvitationsApi } from "./invitations/endpoints.ts";
import { LiveApi } from "./live/endpoints.ts";
import { MembersApi } from "./members/endpoints.ts";
import { OrganizationsApi } from "./organizations/endpoints.ts";
import { ParticipantsApi } from "./participants/endpoints.ts";
import { RoundsApi } from "./rounds/endpoints.ts";
import { CompetitionSponsorsApi, SponsorsApi } from "./sponsors/endpoints.ts";
import { SubmissionsApi } from "./submissions/endpoints.ts";
import { TopicsApi } from "./topics/endpoints.ts";
import { UploadsApi } from "./uploads/endpoints.ts";
import { ValidationsApi } from "./validations/endpoints.ts";
import { JurorsApi } from "./jurors/endpoints.ts";

export const User = Schema.Struct({
  id: Schema.String,
  email: Schema.String,
  name: Schema.String,
}).annotate({ identifier: "User" });

export type User = typeof User.Type;

export class UsersApi extends HttpApiGroup.make("users")
  .add(HttpApiEndpoint.get("me", "/me", { success: User }))
  .prefix("/users")
  .middleware(Authenticated) {}

export class Api extends HttpApi.make("blikka")
  .add(UsersApi)
  .add(OrganizationsApi)
  .add(CompetitionsApi)
  .add(TopicsApi)
  .add(ClassesApi)
  .add(DivisionsApi)
  .add(LiveApi)
  .add(LiveContactSheetsApi)
  .add(UploadsApi)
  .add(ValidationsApi)
  .add(ContactSheetsApi)
  .add(ExportsApi)
  .add(ExportPullApi)
  .add(ParticipantsApi)
  .add(SubmissionsApi)
  .add(InvitationsApi)
  .add(MembersApi)
  .add(RoundsApi)
  .add(JurorsApi)
  .add(BallotsApi)
  .add(SponsorsApi)
  .add(CompetitionSponsorsApi)
  .annotate(OpenApi.Title, "Blikka API")
  .annotate(OpenApi.Version, "0.1.0") {}
