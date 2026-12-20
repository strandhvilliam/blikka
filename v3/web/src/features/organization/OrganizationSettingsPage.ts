import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { errorText, trustedJson } from "@/api/client.ts";
import {
  DeleteOrganization,
  DeleteOrganizationAvatar,
  OrganizationQuery,
  RenameOrganization,
  UploadOrganizationAvatar,
} from "@/api/organizations.ts";
import type { SessionUser } from "@/api/session.ts";
import { DeleteDangerSectionView } from "@/components/DeleteDangerSection.ts";
import { FormError } from "@/components/FormError.ts";
import { IconTrash, IconUpload } from "@/components/icons.ts";
import { OrgAvatar } from "@/components/OrgAvatar.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { Section, SettingsForm } from "@/components/Section.ts";
import { UiButton, UiInput } from "@/components/ui/kit.ts";
import { ORG_AVATAR_ACCEPT, prepareOrgAvatarFile } from "@/lib/orgAvatar.ts";
import { AppNavigation } from "@/routes/routes.ts";
import { OrgTermsSection } from "./OrgTermsSection.ts";

const OrganizationSettingsMessage = UiSchema.TaggedEnum({
  ResetOrganization: {},
  PickedAvatarFile: { file: Schema.instanceOf(File) },
  PreparedAvatar: {
    file: Schema.instanceOf(File),
    contentType: Schema.Literals(["image/png", "image/webp", "image/jpeg"]),
  },
  FailedAvatarPrep: { message: Schema.String },
  SucceededAvatarChange: {},
  FailedAvatarChange: { message: Schema.String },
  ClickedRemoveAvatar: {},
  UpdatedName: { value: Schema.String },
  SubmittedRename: {},
  SucceededRename: { name: Schema.String },
  FailedRename: {},
  SetDeleteOpen: { open: Schema.Boolean },
  ConfirmedDelete: {},
  SucceededDelete: {},
  FailedDelete: {},
});

const prepErrorMessage = (reason: "unsupported" | "too_large" | "rasterize_failed"): string => {
  switch (reason) {
    case "unsupported":
      return "Use a PNG, JPEG, WebP, or SVG image.";
    case "too_large":
      return "Image must be 5 MB or smaller.";
    case "rasterize_failed":
      return "Couldn't read that SVG image. Try exporting it as PNG.";
  }
};

const PrepareOrgAvatarCommand = Command.make(
  "organization/PrepareAvatar",
  { args: { file: Schema.instanceOf(File) } },
  ({ file }) =>
    prepareOrgAvatarFile(file).pipe(
      Effect.match({
        onSuccess: (prepared) =>
          OrganizationSettingsMessage.PreparedAvatar({
            file: prepared.file,
            contentType: prepared.contentType,
          }),
        onFailure: (error) => OrganizationSettingsMessage.FailedAvatarPrep({ message: prepErrorMessage(error.reason) }),
      }),
    ),
);

const OrganizationSettingsModel = Schema.Struct({
  name: Schema.NullOr(Schema.String),
  savedName: Schema.NullOr(Schema.String),
  renameSaved: Schema.Boolean,
  renameError: Schema.Boolean,
  avatarError: Schema.NullOr(Schema.String),
  deleteOpen: Schema.Boolean,
  deleteError: Schema.NullOr(Schema.String),
});

const emptyModel = (): typeof OrganizationSettingsModel.Type => ({
  name: null,
  savedName: null,
  renameSaved: false,
  renameError: false,
  avatarError: null,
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
    PickedAvatarFile: ($, { file }) => $.evolve({ avatarError: null }).run(PrepareOrgAvatarCommand.make({ file })),
    PreparedAvatar: ($, { file, contentType }) =>
      $.evolve({ avatarError: null }).run(
        UploadOrganizationAvatar.make({
          organizationId: $.props.organizationId,
          contentType,
          file,
        }).pipe(
          Command.match({
            onSuccess: () => OrganizationSettingsMessage.SucceededAvatarChange(),
            onFailure: (error) =>
              OrganizationSettingsMessage.FailedAvatarChange({
                message: errorText(
                  error,
                  {
                    OrganizationAvatarTooLarge: "Image must be 5 MB or smaller.",
                    OrganizationAvatarUnsupported: "Use a PNG, JPEG, WebP, or SVG image.",
                    OrganizationAvatarMissing: "Upload didn't finish. Try again.",
                  },
                  "Couldn't upload the image. Try again.",
                ),
              }),
          }),
        ),
      ),
    FailedAvatarPrep: ($, { message }) => $.evolve({ avatarError: message }),
    SucceededAvatarChange: ($) => $.evolve({ avatarError: null }),
    FailedAvatarChange: ($, { message }) => $.evolve({ avatarError: message }),
    ClickedRemoveAvatar: ($) =>
      $.evolve({ avatarError: null }).run(
        DeleteOrganizationAvatar.make({ organizationId: $.props.organizationId }).pipe(
          Command.match({
            onSuccess: () => OrganizationSettingsMessage.SucceededAvatarChange(),
            onFailure: () =>
              OrganizationSettingsMessage.FailedAvatarChange({ message: "Couldn't remove the image. Try again." }),
          }),
        ),
      ),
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
    const uploadingAvatar = h.isRunning(PrepareOrgAvatarCommand) || h.isRunning(UploadOrganizationAvatar);
    const removingAvatar = h.isRunning(DeleteOrganizationAvatar);
    const avatarBusy = uploadingAvatar || removingAvatar;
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
        description: "Profile image, name, event terms, and deleting the organization.",
      }),
      h.div.class("flex flex-col gap-8").children(
        Section(h, {
          id: h.id("org-avatar-heading"),
          title: "Profile image",
          description: "Shown on event pages, emails, link previews, and the sidebar.",
          hint: "Square PNG, JPEG, WebP, or SVG up to 5 MB.",
          children: h.div.class("flex flex-col gap-3").children(
            h.div.class("flex items-center gap-4").children(
              OrgAvatar(h, {
                name: organization.name,
                avatarUrl: organization.avatar_url,
                class: "size-16 rounded-2xl text-xl [corner-shape:squircle]",
              }),
              canWrite
                ? h.div.class("flex flex-wrap items-center gap-2").children(
                    h.label
                      .class(
                        `inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground shadow-2xs transition-colors hover:bg-muted ${
                          avatarBusy ? "pointer-events-none opacity-50" : ""
                        }`,
                      )
                      .children(
                        IconUpload(h, { size: 15 }),
                        uploadingAvatar ? "Uploading…" : organization.avatar_url ? "Replace" : "Upload image",
                        h.input
                          .attrs({ type: "file", accept: ORG_AVATAR_ACCEPT, hidden: "" })
                          .value("")
                          .on("change", ({ files }) => {
                            const picked = files[0];

                            return picked ? OrganizationSettingsMessage.PickedAvatarFile({ file: picked }) : undefined;
                          }),
                      ),
                    organization.avatar_url
                      ? UiButton(h, {
                          type: "button",
                          variant: "ghost",
                          class: "h-9 px-2.5 text-sm text-muted-foreground hover:text-destructive",
                          disabled: avatarBusy,
                          onClick: OrganizationSettingsMessage.ClickedRemoveAvatar(),
                          children: [IconTrash(h, { size: 15 }), removingAvatar ? "Removing…" : "Remove"],
                        })
                      : null,
                  )
                : null,
            ),
            FormError(h, model.avatarError),
          ),
        }),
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
        OrgTermsSection(h, {
          key: `org-terms-${organization.id}`,
          props: {
            organizationId: organization.id,
            organizationName: organization.name,
            canWrite,
          },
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
