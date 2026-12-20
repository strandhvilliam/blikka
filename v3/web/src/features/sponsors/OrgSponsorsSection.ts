import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { errorText, trustedJson } from "@/api/client.ts";
import {
  DeleteSponsor,
  SaveSponsor,
  type SaveSponsorResult,
  type Sponsor,
  SponsorLogoMutation,
  SponsorsQuery,
} from "@/api/sponsors.ts";
import { Card } from "@/components/Card.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { IconBooks, IconExternalLink, IconPencil, IconPhoto, IconPlus, IconTrash } from "@/components/icons.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { UiButton, UiField, UiInput } from "@/components/ui/kit.ts";
import { toastError, toastSuccess } from "@/components/ui/toast.ts";
import { SponsorLogoSlot } from "./SponsorLogoWell.ts";
import {
  detectSponsorLogoContentType,
  displayHost,
  MAX_SPONSOR_LOGO_BYTES,
  validateWebsiteUrl,
} from "./sponsorLogo.ts";

const DeletingSponsor = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
});

const StagedLogo = Schema.Struct({
  file: Schema.NullOr(Schema.instanceOf(File)),
  contentType: Schema.NullOr(Schema.Literals(["image/svg+xml", "image/png", "image/webp", "image/jpeg"])),
  removed: Schema.Boolean,
});

const emptyStagedLogo = (): typeof StagedLogo.Type => ({
  file: null,
  contentType: null,
  removed: false,
});

const toLogoMutation = (staged: typeof StagedLogo.Type, hasRemoteLogo: boolean): SponsorLogoMutation => {
  if (staged.file !== null && staged.contentType !== null) {
    return SponsorLogoMutation.Upload({ contentType: staged.contentType, file: staged.file });
  }

  if (staged.removed && hasRemoteLogo) {
    return SponsorLogoMutation.Remove();
  }

  return SponsorLogoMutation.Keep();
};

const OrgSponsorsSectionMessage = UiSchema.TaggedEnum({
  ResetOrganization: {},
  OpenCreate: {},
  OpenEdit: { sponsor: trustedJson<Sponsor>() },
  SetEditorOpen: { open: Schema.Boolean },
  UpdatedName: { name: Schema.String },
  UpdatedWebsite: { website: Schema.String },
  PickedLogo: {
    variant: Schema.Literals(["light", "dark"]),
    file: Schema.instanceOf(File),
  },
  ClickedRemoveLogo: { variant: Schema.Literals(["light", "dark"]) },
  SubmittedEditor: {},
  SavedSponsor: { result: trustedJson<SaveSponsorResult>(), wasCreate: Schema.Boolean },
  FailedSaveSponsor: { message: Schema.String },
  RequestedDelete: { id: Schema.String, name: Schema.String },
  SetDeleteOpen: { open: Schema.Boolean },
  ConfirmedDelete: {},
  DeletedSponsor: {},
  FailedDelete: { message: Schema.String },
});

const OrgSponsorsSectionModel = Schema.Struct({
  editorOpen: Schema.Boolean,
  editingId: Schema.NullOr(Schema.String),
  name: Schema.String,
  website: Schema.String,
  lightLogo: StagedLogo,
  darkLogo: StagedLogo,
  editorError: Schema.NullOr(Schema.String),
  logoError: Schema.NullOr(Schema.String),
  deleting: Schema.NullOr(DeletingSponsor),
  deleteError: Schema.NullOr(Schema.String),
});

const emptyModel = (): typeof OrgSponsorsSectionModel.Type => ({
  editorOpen: false,
  editingId: null,
  name: "",
  website: "",
  lightLogo: emptyStagedLogo(),
  darkLogo: emptyStagedLogo(),
  editorError: null,
  logoError: null,
  deleting: null,
  deleteError: null,
});

export const OrgSponsorsSection = Html.component({
  name: "OrgSponsorsSection",
  props: Schema.Struct({
    organizationId: Schema.String,
    canWrite: Schema.Boolean,
  }),
  model: OrgSponsorsSectionModel,
  message: OrgSponsorsSectionMessage,
  queries: {
    sponsors: {
      query: SponsorsQuery,
      args: ({ props }) => ({ organizationId: props.organizationId }),
    },
  },
}).make({
  init: emptyModel,
  onPropsChange: (next, previous) =>
    next.organizationId !== previous.organizationId ? OrgSponsorsSectionMessage.ResetOrganization() : undefined,
  update: {
    ResetOrganization: ($) => $.set(emptyModel()),
    OpenCreate: ($) =>
      $.evolve({
        editorOpen: true,
        editingId: null,
        name: "",
        website: "",
        lightLogo: emptyStagedLogo(),
        darkLogo: emptyStagedLogo(),
        editorError: null,
        logoError: null,
      }),
    OpenEdit: ($, { sponsor }) =>
      $.evolve({
        editorOpen: true,
        editingId: sponsor.id,
        name: sponsor.name,
        website: sponsor.website_url ?? "",
        lightLogo: emptyStagedLogo(),
        darkLogo: emptyStagedLogo(),
        editorError: null,
        logoError: null,
      }),
    SetEditorOpen: ($, { open }) =>
      open
        ? $.model
        : $.evolve({
            editorOpen: false,
            editingId: null,
            lightLogo: emptyStagedLogo(),
            darkLogo: emptyStagedLogo(),
            editorError: null,
            logoError: null,
          }),
    UpdatedName: ($, { name }) => $.evolve({ name, editorError: null }),
    UpdatedWebsite: ($, { website }) => $.evolve({ website, editorError: null }),
    PickedLogo: ($, { variant, file }) => {
      if (file.size > MAX_SPONSOR_LOGO_BYTES) {
        return $.evolve({ logoError: "Logos must be 5 MB or smaller." });
      }

      const contentType = detectSponsorLogoContentType(file);

      if (contentType === null) {
        return $.evolve({ logoError: "Upload an SVG, PNG, WebP, or JPEG logo." });
      }

      const nextSlot = { file, contentType, removed: false };

      return variant === "dark"
        ? $.evolve({ darkLogo: nextSlot, logoError: null })
        : $.evolve({ lightLogo: nextSlot, logoError: null });
    },
    ClickedRemoveLogo: ($, { variant }) => {
      const cleared = { file: null, contentType: null, removed: true };

      return variant === "dark"
        ? $.evolve({ darkLogo: cleared, logoError: null })
        : $.evolve({ lightLogo: cleared, logoError: null });
    },
    SubmittedEditor: ($) => {
      const trimmedName = $.model.name.trim();

      if (!trimmedName) {
        return $.model;
      }

      const checkedWebsite = validateWebsiteUrl($.model.website);

      if (!checkedWebsite.ok) {
        return $.evolve({ editorError: checkedWebsite.error });
      }

      const existing =
        $.model.editingId !== null && AsyncResult.isSuccess($.queries.sponsors)
          ? ($.queries.sponsors.value.find((s) => s.id === $.model.editingId) ?? null)
          : null;

      const wasCreate = $.model.editingId === null;

      return $.evolve({ editorError: null, logoError: null }).run(
        SaveSponsor.make({
          id: $.model.editingId,
          organizationId: $.props.organizationId,
          name: trimmedName,
          websiteUrl: checkedWebsite.url,
          lightLogo: toLogoMutation($.model.lightLogo, existing?.logo_url !== null && existing !== null),
          darkLogo: toLogoMutation($.model.darkLogo, existing?.dark_logo_url !== null && existing !== null),
        }).pipe(
          Command.match({
            onSuccess: (result) => OrgSponsorsSectionMessage.SavedSponsor({ result, wasCreate }),
            onFailure: () =>
              OrgSponsorsSectionMessage.FailedSaveSponsor({
                message: wasCreate ? "Couldn't add the sponsor. Try again." : "Couldn't save changes. Try again.",
              }),
          }),
        ),
      );
    },
    SavedSponsor: ($, { result, wasCreate }) => {
      if (result.logoError !== null) {
        const message = errorText(
          result.logoError,
          {
            SponsorLogoTooLarge: "Logos must be 5 MB or smaller.",
            SponsorLogoUnsupported: "That file isn't a valid SVG, PNG, WebP, or JPEG logo.",
            SponsorLogoMissing: "The logo upload didn't finish. Try again.",
          },
          "Sponsor saved, but the logo couldn't be uploaded. Try again.",
        );

        return $.evolve({
          editingId: result.sponsor.id,
          name: result.sponsor.name,
          website: result.sponsor.website_url ?? "",
          lightLogo: emptyStagedLogo(),
          darkLogo: emptyStagedLogo(),
          editorError: null,
          logoError: message,
        }).run(toastError(message));
      }

      return $.evolve({
        editorOpen: false,
        editingId: null,
        lightLogo: emptyStagedLogo(),
        darkLogo: emptyStagedLogo(),
        editorError: null,
        logoError: null,
      }).run(toastSuccess(wasCreate ? `${result.sponsor.name} added to library` : "Sponsor updated"));
    },
    FailedSaveSponsor: ($, { message }) => $.evolve({ editorError: message }),
    RequestedDelete: ($, { id, name }) => $.evolve({ deleting: { id, name }, deleteError: null }),
    SetDeleteOpen: ($, { open }) => (open ? $.model : $.evolve({ deleting: null, deleteError: null })),
    ConfirmedDelete: ($) => {
      if ($.model.deleting === null) {
        return $.model;
      }

      return $.evolve({ deleteError: null }).run(
        DeleteSponsor.make({ id: $.model.deleting.id }).pipe(
          Command.match({
            onSuccess: () => OrgSponsorsSectionMessage.DeletedSponsor(),
            onFailure: () =>
              OrgSponsorsSectionMessage.FailedDelete({ message: "Couldn't delete the sponsor. Try again." }),
          }),
        ),
      );
    },
    DeletedSponsor: ($) =>
      $.evolve({ deleting: null, deleteError: null, editorOpen: false, editingId: null }).run(
        toastSuccess("Sponsor deleted"),
      ),
    FailedDelete: ($, { message }) => $.evolve({ deleteError: message }),
  },
  view: (h, model) =>
    AsyncResult.match(h.queries.sponsors, {
      onInitial: () => RoutePending(h),
      onFailure: () => RouteError(h),
      onSuccess: ({ value: sponsors }) => {
        const { canWrite } = h.props;
        const editingSponsor = model.editingId ? (sponsors.find((s) => s.id === model.editingId) ?? null) : null;
        const saving = h.isRunning(SaveSponsor);

        return h.section
          .attr("aria-labelledby", "library-sponsors-heading")
          .class("flex flex-col gap-5 border-t border-border pt-6")
          .children(
            h.div.class("flex flex-wrap items-center justify-between gap-4").children(
              h.div.class("flex min-w-[min(100%,16rem)] flex-1 flex-col gap-1").children(
                h.h2
                  .attr("id", "library-sponsors-heading")
                  .class("text-base font-semibold tracking-[-0.015em] text-foreground")
                  .children(
                    "Sponsors",
                    sponsors.length > 0
                      ? h.span
                          .class("ms-2 align-[0.0625rem] font-mono text-xs font-normal text-muted-foreground")
                          .children(String(sponsors.length))
                      : null,
                  ),
                h.p
                  .class("text-sm text-muted-foreground")
                  .children("Partner brands and light/dark logos. Attach them to any event, topic, or contact sheet."),
              ),
              canWrite && sponsors.length > 0
                ? UiButton(h, {
                    variant: "solid",
                    class: "ps-3 pe-3.5",
                    onClick: OrgSponsorsSectionMessage.OpenCreate(),
                    children: [IconPlus(h), "New sponsor"],
                  })
                : null,
            ),
            sponsors.length === 0
              ? Card(h, {
                  class: "overflow-hidden",
                  children: EmptyState(h, {
                    icon: IconBooks,
                    title: "No sponsors in your library yet",
                    description:
                      "Add a partner once here with light and dark logos, then apply them inside any event, topic, or contact sheet.",
                    children: canWrite
                      ? UiButton(h, {
                          variant: "solid",
                          onClick: OrgSponsorsSectionMessage.OpenCreate(),
                          children: [IconPlus(h), "New sponsor"],
                        })
                      : undefined,
                  }),
                })
              : h.div.class("grid gap-4 sm:grid-cols-2 lg:grid-cols-3").children(
                  ...sponsors.map((sponsor) =>
                    h.div.key(sponsor.id).children(
                      Card(h, {
                        class: "flex h-full flex-col overflow-hidden",
                        children: [
                          h.div
                            .class(
                              `grid h-28 border-b border-border/70 ${
                                sponsor.dark_logo_url ? "grid-cols-2 divide-x divide-border/70" : "grid-cols-1"
                              }`,
                            )
                            .children(
                              h.div
                                .class("flex items-center justify-center bg-[#fafaf8] p-4")
                                .children(
                                  sponsor.logo_url
                                    ? h.img
                                        .attr("src", sponsor.logo_url)
                                        .attr("alt", sponsor.name)
                                        .class("max-h-full max-w-full object-contain")
                                    : h.div
                                        .class("flex flex-col items-center gap-1 text-black/35")
                                        .children(
                                          IconPhoto(h, { size: 22 }),
                                          h.span.class("text-[11px]").children("No logo"),
                                        ),
                                ),
                              sponsor.dark_logo_url
                                ? h.div
                                    .class("flex items-center justify-center bg-[#141416] p-4")
                                    .children(
                                      h.img
                                        .attr("src", sponsor.dark_logo_url)
                                        .attr("alt", `${sponsor.name} (dark surface)`)
                                        .class("max-h-full max-w-full object-contain"),
                                    )
                                : null,
                            ),
                          h.div.class("flex flex-1 flex-col gap-3 p-4").children(
                            h.div.class("flex min-w-0 flex-col gap-0.5").children(
                              h.h3.class("truncate text-sm font-semibold text-foreground").children(sponsor.name),
                              sponsor.website_url
                                ? h.a
                                    .attr("href", sponsor.website_url)
                                    .attr("target", "_blank")
                                    .attr("rel", "noopener noreferrer")
                                    .class(
                                      "inline-flex w-fit max-w-full items-center gap-1 truncate text-xs text-muted-foreground hover:text-foreground",
                                    )
                                    .children(
                                      h.span.class("truncate").children(displayHost(sponsor.website_url)),
                                      IconExternalLink(h, { size: 12, class: "shrink-0" }),
                                    )
                                : h.span.class("text-xs text-muted-foreground/75").children("No website link"),
                            ),
                            canWrite
                              ? h.div
                                  .class(
                                    "mt-auto flex items-center justify-between gap-2 border-t border-border/60 pt-3",
                                  )
                                  .children(
                                    UiButton(h, {
                                      variant: "outline",
                                      class: "h-8 px-2.5 text-xs",
                                      onClick: OrgSponsorsSectionMessage.OpenEdit({ sponsor }),
                                      children: [IconPencil(h, { size: 13 }), "Edit"],
                                    }),
                                    UiButton(h, {
                                      variant: "ghost",
                                      class: "h-8 px-2 text-xs text-muted-foreground hover:text-destructive",
                                      "aria-label": `Delete ${sponsor.name}`,
                                      onClick: OrgSponsorsSectionMessage.RequestedDelete({
                                        id: sponsor.id,
                                        name: sponsor.name,
                                      }),
                                      children: IconTrash(h, { size: 14 }),
                                    }),
                                  )
                              : null,
                          ),
                        ],
                      }),
                    ),
                  ),
                ),
            canWrite
              ? FormDialogView(h, {
                  key: "org-sponsor-editor",
                  open: model.editorOpen,
                  title: editingSponsor ? editingSponsor.name : "New sponsor",
                  description: editingSponsor
                    ? "Update details or swap logos for light and dark surfaces."
                    : "Add a partner brand and optional light/dark logos to your organization library.",
                  onOpenChange: (open) => OrgSponsorsSectionMessage.SetEditorOpen({ open }),
                  children: h.form
                    .class("flex flex-col gap-5")
                    .on("submit", OrgSponsorsSectionMessage.SubmittedEditor())
                    .children(
                      h.div.class("flex flex-col gap-4").children(
                        UiField(h, {
                          id: "sponsor-name",
                          label: "Name",
                          children: UiInput(h, {
                            id: "sponsor-name",
                            autofocus: !editingSponsor,
                            autocomplete: "off",
                            required: true,
                            maxLength: 100,
                            placeholder: "Fujifilm Nordic",
                            value: model.name,
                            onInput: (name) => OrgSponsorsSectionMessage.UpdatedName({ name }),
                          }),
                        }),
                        UiField(h, {
                          id: "sponsor-website",
                          label: "Website (optional)",
                          error: model.editorError,
                          children: UiInput(h, {
                            id: "sponsor-website",
                            autocomplete: "off",
                            maxLength: 500,
                            placeholder: "https://fujifilm.com",
                            value: model.website,
                            invalid: model.editorError !== null,
                            onInput: (website) => OrgSponsorsSectionMessage.UpdatedWebsite({ website }),
                          }),
                        }),
                      ),
                      h.div.class("flex flex-col gap-3 border-t border-border pt-4").children(
                        h.div
                          .class("flex flex-col gap-0.5")
                          .children(
                            h.h4.class("text-xs font-semibold text-foreground").children("Logos"),
                            h.p
                              .class("text-xs text-muted-foreground")
                              .children("SVG or transparent PNG works best across web dark mode and print paper."),
                          ),
                        h.div.class("grid gap-3 sm:grid-cols-2").children(
                          SponsorLogoSlot(h, {
                            sponsorName: model.name,
                            variant: "light",
                            existingUrl: editingSponsor?.logo_url ?? null,
                            existingContentType: editingSponsor?.logo_content_type ?? null,
                            stagedFile: model.lightLogo.file,
                            stagedContentType: model.lightLogo.contentType,
                            removed: model.lightLogo.removed,
                            disabled: saving,
                            canWrite,
                            onPickFile: (file) => OrgSponsorsSectionMessage.PickedLogo({ variant: "light", file }),
                            onRemove: OrgSponsorsSectionMessage.ClickedRemoveLogo({ variant: "light" }),
                          }),
                          SponsorLogoSlot(h, {
                            sponsorName: model.name,
                            variant: "dark",
                            existingUrl: editingSponsor?.dark_logo_url ?? null,
                            existingContentType: editingSponsor?.dark_logo_content_type ?? null,
                            stagedFile: model.darkLogo.file,
                            stagedContentType: model.darkLogo.contentType,
                            removed: model.darkLogo.removed,
                            disabled: saving,
                            canWrite,
                            onPickFile: (file) => OrgSponsorsSectionMessage.PickedLogo({ variant: "dark", file }),
                            onRemove: OrgSponsorsSectionMessage.ClickedRemoveLogo({ variant: "dark" }),
                          }),
                        ),
                        FormError(h, model.logoError),
                      ),
                      h.div.class("flex justify-end gap-2 border-t border-border pt-4").children(
                        UiButton(h, {
                          type: "button",
                          variant: "ghost",
                          disabled: saving,
                          onClick: OrgSponsorsSectionMessage.SetEditorOpen({ open: false }),
                          children: "Cancel",
                        }),
                        UiButton(h, {
                          type: "submit",
                          variant: "solid",
                          disabled: saving || !model.name.trim(),
                          pending: saving,
                          children: editingSponsor ? "Save changes" : "Add sponsor",
                        }),
                      ),
                    ),
                })
              : null,
            ConfirmDialogView(h, {
              key: "delete-org-sponsor-dialog",
              open: model.deleting !== null,
              title: model.deleting ? `Delete ${model.deleting.name}?` : "",
              description: "This removes the sponsor from your organization library and from every event and topic.",
              action: "Delete sponsor",
              pending: h.isRunning(DeleteSponsor),
              error: model.deleteError,
              onOpenChange: (open) => OrgSponsorsSectionMessage.SetDeleteOpen({ open }),
              onConfirm: OrgSponsorsSectionMessage.ConfirmedDelete(),
            }),
          );
      },
    }),
});
