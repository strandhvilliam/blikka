import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import { OrganizationQuery } from "@/api/organizations.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { OrgSponsorsSection } from "@/features/sponsors/OrgSponsorsSection.ts";

export const LibraryPage = Html.component({
  name: "LibraryPage",
  props: Schema.Struct({
    organizationId: Schema.String,
  }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    AsyncResult.match(h.queries.organization, {
      onInitial: () => RoutePending(h),
      onFailure: () => RouteError(h),
      onSuccess: ({ value: organization }) => {
        const canWrite = organization.permissions.includes("organization:write");

        return h.main.class("mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-6 md:px-8").children(
          PageHeader(h, {
            title: "Library",
            description: `Reusable assets shared across ${organization.name}'s events.`,
          }),
          OrgSponsorsSection(h, {
            key: "library-sponsors",
            props: { organizationId: h.props.organizationId, canWrite },
          }),
        );
      },
    }),
});
