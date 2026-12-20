import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import { DeleteOrganization, OrganizationQuery, RenameOrganization } from "@/api/organizations.ts";
import type { SessionUser } from "@/api/session.ts";
import { DeleteDangerSectionView } from "@/components/DeleteDangerSection.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { SettingsForm } from "@/components/Section.ts";
import { UiInput } from "@/components/ui/kit.ts";
import { AppNavigation } from "@/routes/routes.ts";

const OrganizationSettingsMessage = UiSchema.TaggedEnum({
  ResetOrganization: {},
  UpdatedName: { value: Schema.String },
  SubmittedRename: {},
  SucceededRename: { name: Schema.String },
  FailedRename: {},
  SetDeleteOpen: { open: Schema.Boolean },
  ConfirmedDelete: {},
  SucceededDelete: {},
  FailedDelete: {},
});

const OrganizationSettingsModel = Schema.Struct({
  name: Schema.NullOr(Schema.String),
  savedName: Schema.NullOr(Schema.String),
  renameSaved: Schema.Boolean,
  renameError: Schema.Boolean,
  deleteOpen: Schema.Boolean,
  deleteError: Schema.NullOr(Schema.String),
});

const emptyModel = (): typeof OrganizationSettingsModel.Type => ({
  name: null,
  savedName: null,
  renameSaved: false,
  renameError: false,
  deleteOpen: false,
  deleteError: null,
});

export const OrganizationSettingsPage = Html.component({
  name: "OrganizationSettingsPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    session: trustedJson<SessionUser>(),
  }),
  model: OrganizationSettingsModel,
  message: OrganizationSettingsMessage,
  queries: {
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
  },
}).make({
  init: emptyModel,
  onPropsChange: (props, previous) =>
    props.organizationId !== previous.organizationId ? OrganizationSettingsMessage.ResetOrganization() : undefined,
  update: {
    ResetOrganization: ($) => $.set(emptyModel()),
    UpdatedName: ($, { value }) => $.evolve({ name: value, renameError: false }),
    SubmittedRename: ($) => {
      const orgResult = $.queries.organization;

      if (!AsyncResult.isSuccess(orgResult)) {
        return $.model;
      }

      const organization = orgResult.value;
      const baseline = $.model.savedName ?? organization.name;
      const trimmed = ($.model.name ?? organization.name).trim();

      if (!trimmed || trimmed === baseline || !organization.permissions.includes("organization:write")) {
        return $.model;
      }

      return $.evolve({ renameError: false, renameSaved: false }).run(
        RenameOrganization.make({ id: $.props.organizationId, name: trimmed }).pipe(
          Command.match({
            onSuccess: (updated) => OrganizationSettingsMessage.SucceededRename({ name: updated.name }),
            onFailure: () => OrganizationSettingsMessage.FailedRename(),
          }),
        ),
      );
    },
    SucceededRename: ($, { name }) => $.evolve({ name, savedName: name, renameSaved: true, renameError: false }),
    FailedRename: ($) => $.evolve({ renameError: true, renameSaved: false }),
    SetDeleteOpen: ($, { open }) => $.evolve({ deleteOpen: open, deleteError: null }),
    ConfirmedDelete: ($) =>
      $.evolve({ deleteError: null }).run(
        DeleteOrganization.make({ id: $.props.organizationId }).pipe(
          Command.match({
            onSuccess: () => OrganizationSettingsMessage.SucceededDelete(),
            onFailure: () => OrganizationSettingsMessage.FailedDelete(),
          }),
        ),
      ),
    SucceededDelete: ($) =>
      $.evolve({ deleteOpen: false, deleteError: null }).run(AppNavigation.DashboardIndex.push().pipe(Command.asNoop)),
    FailedDelete: ($) => $.evolve({ deleteError: "Couldn't delete the organization. Try again." }),
  },
  view: (h, model) => {
    const orgResult = h.queries.organization;

    if (AsyncResult.isFailure(orgResult)) {
      return RouteError(h);
    }

    if (!AsyncResult.isSuccess(orgResult)) {
      return RoutePending(h);
    }

    const organization = orgResult.value;
    const canWrite = organization.permissions.includes("organization:write");
    const baseline = model.savedName ?? organization.name;
    const currentName = model.name ?? organization.name;
    const unchanged = currentName.trim() === baseline;
    const renaming = h.isRunning(RenameOrganization);
    const deleting = h.isRunning(DeleteOrganization);

    let nameField = h.div.attr("data-slot", "field").class("max-w-md");

    if (!canWrite) {
      nameField = nameField.attr("data-disabled", "");
    }

    if (model.renameError) {
      nameField = nameField.attr("data-invalid", "");
    }

    return h.main.class("mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 md:px-8").children(
      PageHeader(h, {
        title: "Settings",
        description: "The organization's name, and deleting it.",
      }),
      h.div.class("flex flex-col gap-8").children(
        SettingsForm(h, {
          id: h.id("org-name-heading"),
          title: "Name",
          description: "Shown to members and on every event's page.",
          canWrite,
          saved: model.renameSaved && unchanged,
          error: model.renameError ? "Couldn't save the name. Try again." : false,
          disabled: renaming || unchanged || !currentName.trim(),
          pending: renaming,
          onSubmit: OrganizationSettingsMessage.SubmittedRename(),
          children: nameField.children(
            h.label
              .attr("for", "organization-name")
              .attr("data-slot", "field-label")
              .class("sr-only")
              .children("Organization name"),
            UiInput(h, {
              id: "organization-name",
              required: true,
              maxLength: 100,
              disabled: !canWrite,
              invalid: model.renameError,
              value: currentName,
              onInput: (value) => OrganizationSettingsMessage.UpdatedName({ value }),
            }),
          ),
        }),
        organization.role === "owner"
          ? DeleteDangerSectionView(h, {
              id: h.id("delete-org-heading"),
              key: `delete-organization-${organization.id}`,
              open: model.deleteOpen,
              title: "Delete organization",
              description: "Its events and everyone's access to them go with it.",
              triggerLabel: "Delete organization",
              dialogTitle: `Delete ${organization.name}?`,
              dialogDescription:
                "Its events go with it, and no member can reach it any more. This can't be undone here.",
              confirmLabel: "Delete forever",
              pending: deleting,
              error: model.deleteError,
              onOpenChange: (open) => OrganizationSettingsMessage.SetDeleteOpen({ open }),
              onConfirm: OrganizationSettingsMessage.ConfirmedDelete(),
            })
          : null,
      ),
    );
  },
});
