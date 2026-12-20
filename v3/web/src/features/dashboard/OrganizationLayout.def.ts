import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import { CompetitionQuery, CompetitionsQuery } from "@/api/competitions.ts";
import { ReceivedInvitationsQuery } from "@/api/invitations.ts";
import { OrganizationQuery, OrganizationsQuery } from "@/api/organizations.ts";
import type { SessionUser } from "@/api/session.ts";
import { ColorSchemeShared } from "@/lib/colorScheme.ts";
import { store, stored } from "@/lib/storage.ts";

const lastEventKey = (organizationId: string) => `blikka:last-event:${organizationId}`;

export const OrgLayoutMessage = UiSchema.TaggedEnum({
  SetMenuOpen: { open: Schema.Boolean },
  SetOrgMenuOpen: { target: Schema.Literals(["aside", "drawer", "breadcrumb"]), open: Schema.Boolean },
  SetAccountMenuOpen: { target: Schema.Literals(["aside", "drawer"]), open: Schema.Boolean },
  PickedOrgMenuItem: { value: Schema.String },
  PickedAccountMenuItem: { value: Schema.String },
  AcceptedInvitation: { orgSlug: Schema.String },
  FailedAcceptInvitation: {},
  SignedOut: {},
  SyncedLastEvent: { lastEventId: Schema.NullOr(Schema.String) },
  ChangedProps: {
    organizationId: Schema.String,
    competitionId: Schema.optional(Schema.String),
  },
});

export const SyncLastEventCommand = Command.make(
  "dashboard/SyncLastEvent",
  {
    args: {
      organizationId: Schema.String,
      competitionId: Schema.optional(Schema.String),
    },
  },
  ({ organizationId, competitionId }) =>
    Effect.sync(() => {
      if (competitionId) {
        store("local", lastEventKey(organizationId), competitionId);
      }

      const lastEventId = competitionId ?? stored("local", lastEventKey(organizationId));

      return OrgLayoutMessage.SyncedLastEvent({ lastEventId });
    }),
);

export const OrgLayoutModel = Schema.Struct({
  menuOpen: Schema.Boolean,
  asideOrgMenuOpen: Schema.Boolean,
  drawerOrgMenuOpen: Schema.Boolean,
  breadcrumbOrgMenuOpen: Schema.Boolean,
  asideAccountMenuOpen: Schema.Boolean,
  drawerAccountMenuOpen: Schema.Boolean,
  acceptingInvitation: Schema.Boolean,
  lastEventId: Schema.NullOr(Schema.String),
});

export type OrgLayoutModel = typeof OrgLayoutModel.Type;

export const OrganizationLayoutDef = Html.component({
  name: "OrganizationLayout",
  props: Schema.Struct({
    organizationId: Schema.String,
    orgSlug: Schema.String,
    competitionId: Schema.optional(Schema.String),
    eventSlug: Schema.optional(Schema.String),
    activeSection: Schema.String,
    session: trustedJson<SessionUser>(),
  }),
  slots: ["content"],
  reads: {
    colorScheme: ColorSchemeShared,
  },
  queries: {
    organizations: {
      query: OrganizationsQuery,
      args: () => ({}),
    },
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
    competitions: {
      query: CompetitionsQuery,
      args: ({ props }) => ({ organizationId: props.organizationId }),
    },
    competition: {
      query: CompetitionQuery,
      args: ({ props }) => (props.competitionId ? { id: props.competitionId } : undefined),
    },
    invitations: {
      query: ReceivedInvitationsQuery,
      args: () => ({}),
    },
  },
  model: OrgLayoutModel,
  message: OrgLayoutMessage,
});
