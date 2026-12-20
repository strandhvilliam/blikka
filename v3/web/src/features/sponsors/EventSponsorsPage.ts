import * as Match from "effect/Match";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { errorText, trustedJson } from "@/api/client.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import {
  AttachCompetitionSponsor,
  type CompetitionSponsor,
  CompetitionSponsorsQuery,
  DetachCompetitionSponsor,
  SaveSponsor,
  type SaveSponsorResult,
  SponsorLogoMutation,
  SponsorsQuery,
  UpdateCompetitionSponsor,
} from "@/api/sponsors.ts";
import { Card } from "@/components/Card.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import {
  IconArrowDown,
  IconArrowUp,
  IconArrowUpRight,
  IconAward,
  IconBooks,
  IconPencil,
  IconPhoto,
  IconPlus,
  IconStar,
  IconStarFilled,
  IconTrash,
} from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { UiButton, UiField, UiInput, UiSwitch } from "@/components/ui/kit.ts";
import { toastError, toastSuccess } from "@/components/ui/toast.ts";
import { position } from "@/lib/format.ts";
import { AppRoute } from "@/routes/routes.ts";
import { SponsorLogoSlot } from "./SponsorLogoWell.ts";
import {
  detectSponsorLogoContentType,
  displayHost,
  MAX_SPONSOR_LOGO_BYTES,
  validateWebsiteUrl,
} from "./sponsorLogo.ts";

type SurfaceField = "show_on_welcome" | "show_on_finished" | "show_on_portal" | "show_on_contact_sheet";

const SURFACE_OPTIONS: ReadonlyArray<{ readonly field: SurfaceField; readonly label: string }> = [
  { field: "show_on_welcome", label: "Welcome" },
  { field: "show_on_finished", label: "Finished" },
  { field: "show_on_portal", label: "Portal" },
  { field: "show_on_contact_sheet", label: "Contact sheet" },
];

const DetachingSponsor = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
});

const StagedLogo = Schema.Struct({
  file: Schema.NullOr(Schema.instanceOf(File)),
  contentType: Schema.NullOr(Schema.Literals(["image/svg+xml", "image/png", "image/webp", "image/jpeg"])),
});

const emptyStagedLogo = (): typeof StagedLogo.Type => ({
  file: null,
  contentType: null,
});

const toUploadMutation = (staged: typeof StagedLogo.Type): SponsorLogoMutation =>
  staged.file !== null && staged.contentType !== null
    ? SponsorLogoMutation.Upload({ contentType: staged.contentType, file: staged.file })
    : SponsorLogoMutation.Keep();

const EventSponsorsMessage = UiSchema.TaggedEnum({
  ResetEvent: {},
  OpenAddDialog: {},
  SetAddOpen: { open: Schema.Boolean },
  PickAttachSponsor: { sponsorId: Schema.String },
  AttachedSponsor: { name: Schema.String },
  FailedAttach: { message: Schema.String },
  ToggleCreateNew: { open: Schema.Boolean },
  UpdatedNewName: { name: Schema.String },
  UpdatedNewWebsite: { website: Schema.String },
  PickedNewLogo: { variant: Schema.Literals(["light", "dark"]), file: Schema.instanceOf(File) },
  RemovedNewLogo: { variant: Schema.Literals(["light", "dark"]) },
  SubmittedNewSponsor: {},
  CreatedForAttach: { result: trustedJson<SaveSponsorResult>() },
  FailedCreateSponsor: { message: Schema.String },
  ToggleSurface: {
    id: Schema.String,
    field: Schema.Literals(["show_on_welcome", "show_on_finished", "show_on_portal", "show_on_contact_sheet"]),
    checked: Schema.Boolean,
  },
  ToggleFeatured: { id: Schema.String, featured: Schema.Boolean },
  MoveSponsor: { id: Schema.String, position: Schema.Number },
  OpenEditPlacement: { item: trustedJson<CompetitionSponsor>() },
  SetEditPlacementOpen: { open: Schema.Boolean },
  UpdatedEditLabel: { label: Schema.String },
  SubmittedEditPlacement: {},
  UpdatedPlacement: { toast: Schema.NullOr(Schema.String) },
  FailedUpdatePlacement: { message: Schema.String },
  RequestDetach: { id: Schema.String, name: Schema.String },
  SetDetachOpen: { open: Schema.Boolean },
  ConfirmDetach: {},
  DetachedSponsor: {},
  FailedDetach: { message: Schema.String },
});

const EventSponsorsModel = Schema.Struct({
  addOpen: Schema.Boolean,
  creatingNew: Schema.Boolean,
  newName: Schema.String,
  newWebsite: Schema.String,
  newLightLogo: StagedLogo,
  newDarkLogo: StagedLogo,
  newLogoError: Schema.NullOr(Schema.String),
  addError: Schema.NullOr(Schema.String),
  attachingSponsorId: Schema.NullOr(Schema.String),
  editingPlacementId: Schema.NullOr(Schema.String),
  editLabel: Schema.String,
  editError: Schema.NullOr(Schema.String),
  detaching: Schema.NullOr(DetachingSponsor),
  detachError: Schema.NullOr(Schema.String),
});

const emptyModel = (): typeof EventSponsorsModel.Type => ({
  addOpen: false,
  creatingNew: false,
  newName: "",
  newWebsite: "",
  newLightLogo: emptyStagedLogo(),
  newDarkLogo: emptyStagedLogo(),
  newLogoError: null,
  addError: null,
  attachingSponsorId: null,
  editingPlacementId: null,
  editLabel: "",
  editError: null,
  detaching: null,
  detachError: null,
});

export const EventSponsorsPage = Html.component({
  name: "EventSponsorsPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    orgSlug: Schema.String,
    competitionId: Schema.String,
    eventSlug: Schema.String,
  }),
  model: EventSponsorsModel,
  message: EventSponsorsMessage,
  queries: {
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
    orgSponsors: {
      query: SponsorsQuery,
      args: ({ props }) => ({ organizationId: props.organizationId }),
    },
    attached: {
      query: CompetitionSponsorsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
  },
}).make({
  init: emptyModel,
  onPropsChange: (next, previous) =>
    next.competitionId !== previous.competitionId ? EventSponsorsMessage.ResetEvent() : undefined,
  update: {
    ResetEvent: ($) => $.set(emptyModel()),
    OpenAddDialog: ($) =>
      $.evolve({
        addOpen: true,
        creatingNew: false,
        newName: "",
        newWebsite: "",
        newLightLogo: emptyStagedLogo(),
        newDarkLogo: emptyStagedLogo(),
        newLogoError: null,
        addError: null,
      }),
    SetAddOpen: ($, { open }) =>
      open
        ? $.model
        : $.evolve({
            addOpen: false,
            creatingNew: false,
            newLightLogo: emptyStagedLogo(),
            newDarkLogo: emptyStagedLogo(),
            newLogoError: null,
            addError: null,
            attachingSponsorId: null,
          }),
    PickAttachSponsor: ($, { sponsorId }) => {
      const sponsor = AsyncResult.isSuccess($.queries.orgSponsors)
        ? $.queries.orgSponsors.value.find((s) => s.id === sponsorId)
        : undefined;

      return $.evolve({ attachingSponsorId: sponsorId, addError: null }).run(
        AttachCompetitionSponsor.make({
          body: {
            competition_id: $.props.competitionId,
            sponsor_id: sponsorId,
          },
        }).pipe(
          Command.match({
            onSuccess: () => EventSponsorsMessage.AttachedSponsor({ name: sponsor?.name ?? "Sponsor" }),
            onFailure: (error) =>
              EventSponsorsMessage.FailedAttach({
                message: errorText(
                  error,
                  { SponsorAlreadyAttached: "That sponsor is already on this event." },
                  "Couldn't add the sponsor. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    AttachedSponsor: ($, { name }) =>
      $.evolve({
        attachingSponsorId: null,
        addOpen: false,
        creatingNew: false,
        newName: "",
        newWebsite: "",
        newLightLogo: emptyStagedLogo(),
        newDarkLogo: emptyStagedLogo(),
        newLogoError: null,
        addError: null,
      }).run(toastSuccess(`${name} added to this event`)),
    FailedAttach: ($, { message }) => $.evolve({ attachingSponsorId: null, addError: message }),
    ToggleCreateNew: ($, { open }) =>
      $.evolve({
        creatingNew: open,
        newLightLogo: emptyStagedLogo(),
        newDarkLogo: emptyStagedLogo(),
        newLogoError: null,
        addError: null,
      }),
    UpdatedNewName: ($, { name }) => $.evolve({ newName: name, addError: null }),
    UpdatedNewWebsite: ($, { website }) => $.evolve({ newWebsite: website, addError: null }),
    PickedNewLogo: ($, { variant, file }) => {
      if (file.size > MAX_SPONSOR_LOGO_BYTES) {
        return $.evolve({ newLogoError: "Logos must be 5 MB or smaller." });
      }

      const contentType = detectSponsorLogoContentType(file);

      if (contentType === null) {
        return $.evolve({ newLogoError: "Upload an SVG, PNG, WebP, or JPEG logo." });
      }

      return variant === "dark"
        ? $.evolve({ newDarkLogo: { file, contentType }, newLogoError: null })
        : $.evolve({ newLightLogo: { file, contentType }, newLogoError: null });
    },
    RemovedNewLogo: ($, { variant }) =>
      variant === "dark"
        ? $.evolve({ newDarkLogo: emptyStagedLogo(), newLogoError: null })
        : $.evolve({ newLightLogo: emptyStagedLogo(), newLogoError: null }),
    SubmittedNewSponsor: ($) => {
      const trimmedName = $.model.newName.trim();

      if (!trimmedName) {
        return $.model;
      }

      const checkedWebsite = validateWebsiteUrl($.model.newWebsite);

      if (!checkedWebsite.ok) {
        return $.evolve({ addError: checkedWebsite.error });
      }

      return $.evolve({ addError: null, newLogoError: null }).run(
        SaveSponsor.make({
          id: null,
          organizationId: $.props.organizationId,
          name: trimmedName,
          websiteUrl: checkedWebsite.url,
          lightLogo: toUploadMutation($.model.newLightLogo),
          darkLogo: toUploadMutation($.model.newDarkLogo),
        }).pipe(
          Command.match({
            onSuccess: (result) => EventSponsorsMessage.CreatedForAttach({ result }),
            onFailure: () =>
              EventSponsorsMessage.FailedCreateSponsor({ message: "Couldn't create sponsor. Try again." }),
          }),
        ),
      );
    },
    CreatedForAttach: ($, { result }) =>
      $.evolve({ attachingSponsorId: result.sponsor.id }).run(
        AttachCompetitionSponsor.make({
          body: {
            competition_id: $.props.competitionId,
            sponsor_id: result.sponsor.id,
          },
        }).pipe(
          Command.match({
            onSuccess: () =>
              EventSponsorsMessage.AttachedSponsor({
                name: result.logoError
                  ? `${result.sponsor.name} (logo couldn't upload; retry in Library)`
                  : result.sponsor.name,
              }),
            onFailure: () => EventSponsorsMessage.FailedAttach({ message: "Created in library, but couldn't attach." }),
          }),
        ),
      ),
    FailedCreateSponsor: ($, { message }) => $.evolve({ addError: message }),
    ToggleSurface: ($, { id, field, checked }) => {
      const body = Match.value(field).pipe(
        Match.when("show_on_welcome", () => ({ show_on_welcome: checked })),
        Match.when("show_on_finished", () => ({ show_on_finished: checked })),
        Match.when("show_on_portal", () => ({ show_on_portal: checked })),
        Match.when("show_on_contact_sheet", () => ({ show_on_contact_sheet: checked })),
        Match.exhaustive,
      );

      return $.run(
        UpdateCompetitionSponsor.make({ id, body }).pipe(
          Command.match({
            onSuccess: () => EventSponsorsMessage.UpdatedPlacement({ toast: null }),
            onFailure: () => EventSponsorsMessage.FailedUpdatePlacement({ message: "Couldn't update placement." }),
          }),
        ),
      );
    },
    ToggleFeatured: ($, { id, featured }) =>
      $.run(
        UpdateCompetitionSponsor.make({ id, body: { featured } }).pipe(
          Command.match({
            onSuccess: () => EventSponsorsMessage.UpdatedPlacement({ toast: null }),
            onFailure: () => EventSponsorsMessage.FailedUpdatePlacement({ message: "Couldn't update sponsor." }),
          }),
        ),
      ),
    MoveSponsor: ($, { id, position: nextPosition }) =>
      $.run(
        UpdateCompetitionSponsor.make({ id, body: { position: nextPosition } }).pipe(
          Command.match({
            onSuccess: () => EventSponsorsMessage.UpdatedPlacement({ toast: null }),
            onFailure: () => EventSponsorsMessage.FailedUpdatePlacement({ message: "Couldn't reorder sponsors." }),
          }),
        ),
      ),
    OpenEditPlacement: ($, { item }) =>
      $.evolve({
        editingPlacementId: item.id,
        editLabel: item.label,
        editError: null,
      }),
    SetEditPlacementOpen: ($, { open }) =>
      open ? $.model : $.evolve({ editingPlacementId: null, editLabel: "", editError: null }),
    UpdatedEditLabel: ($, { label }) => $.evolve({ editLabel: label, editError: null }),
    SubmittedEditPlacement: ($) => {
      if ($.model.editingPlacementId === null) {
        return $.model;
      }

      return $.evolve({ editError: null }).run(
        UpdateCompetitionSponsor.make({
          id: $.model.editingPlacementId,
          body: { label: $.model.editLabel.trim() },
        }).pipe(
          Command.match({
            onSuccess: () => EventSponsorsMessage.UpdatedPlacement({ toast: "Role label saved" }),
            onFailure: () => EventSponsorsMessage.FailedUpdatePlacement({ message: "Couldn't save label. Try again." }),
          }),
        ),
      );
    },
    UpdatedPlacement: ($, { toast }) => {
      const next = $.evolve({ editingPlacementId: null, editError: null });

      return toast ? next.run(toastSuccess(toast)) : next;
    },
    FailedUpdatePlacement: ($, { message }) => $.evolve({ editError: message }).run(toastError(message)),
    RequestDetach: ($, { id, name }) => $.evolve({ detaching: { id, name }, detachError: null }),
    SetDetachOpen: ($, { open }) => (open ? $.model : $.evolve({ detaching: null, detachError: null })),
    ConfirmDetach: ($) => {
      if ($.model.detaching === null) {
        return $.model;
      }

      return $.evolve({ detachError: null }).run(
        DetachCompetitionSponsor.make({ id: $.model.detaching.id }).pipe(
          Command.match({
            onSuccess: () => EventSponsorsMessage.DetachedSponsor(),
            onFailure: () => EventSponsorsMessage.FailedDetach({ message: "Couldn't remove sponsor from this event." }),
          }),
        ),
      );
    },
    DetachedSponsor: ($) =>
      $.evolve({ detaching: null, detachError: null }).run(toastSuccess("Removed from this event")),
    FailedDetach: ($, { message }) => $.evolve({ detachError: message }),
  },
  view: (h, model) =>
    AsyncResult.match(
      AsyncResult.all({
        organization: h.queries.organization,
        orgSponsors: h.queries.orgSponsors,
        attached: h.queries.attached,
      }),
      {
        onInitial: () => RoutePending(h),
        onFailure: () => RouteError(h),
        onSuccess: ({ value: { organization, orgSponsors, attached } }) => {
          const canWrite = organization.permissions.includes("competitions:write");
          const canCreateOrgSponsor = organization.permissions.includes("organization:write");
          const updatingPlacement = h.isRunning(UpdateCompetitionSponsor);
          const attachedIds = new Set(attached.map((item) => item.sponsor_id));
          const availableOrgSponsors = orgSponsors.filter((sponsor) => !attachedIds.has(sponsor.id));

          const libraryHref = AppRoute.OrgLibrary.href({ params: { orgSlug: h.props.orgSlug } });

          const topicsHref = AppRoute.EventTopics.href({
            params: { orgSlug: h.props.orgSlug, eventSlug: h.props.eventSlug },
          });

          const contactSheetsHref = AppRoute.EventContactSheets.href({
            params: { orgSlug: h.props.orgSlug, eventSlug: h.props.eventSlug },
          });

          const editingItem = model.editingPlacementId
            ? (attached.find((item) => item.id === model.editingPlacementId) ?? null)
            : null;

          return h.div.class("flex flex-col gap-6").children(
            PageHeader(h, {
              title: "Sponsors",
              count: attached.length,
              description: "Choose which sponsors from your organization library appear on this event and where.",
              actions: h.div.class("flex flex-wrap items-center gap-2").children(
                h.a
                  .attr("href", libraryHref)
                  .class(
                    "inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground no-underline transition-colors hover:bg-muted",
                  )
                  .children(
                    IconBooks(h, { size: 14, class: "text-muted-foreground" }),
                    "Library",
                    IconArrowUpRight(h, { size: 13 }),
                  ),
                canWrite
                  ? UiButton(h, {
                      variant: "solid",
                      class: "ps-3 pe-3.5",
                      onClick: EventSponsorsMessage.OpenAddDialog(),
                      children: [IconPlus(h), "Add to event"],
                    })
                  : null,
              ),
            }),
            attached.length === 0
              ? Card(h, {
                  class: "overflow-hidden",
                  children: EmptyState(h, {
                    icon: IconAward,
                    title: "No sponsors on this event",
                    description:
                      orgSponsors.length > 0
                        ? "Pick sponsors from your organization library to display them on this event's welcome screen, finished receipt, portal, and contact sheets."
                        : "Add sponsors to your organization library first, or create one right here to apply to this event.",
                    children: canWrite
                      ? UiButton(h, {
                          variant: "solid",
                          onClick: EventSponsorsMessage.OpenAddDialog(),
                          children: [IconPlus(h), "Add to event"],
                        })
                      : undefined,
                  }),
                })
              : h.div.class("flex flex-col gap-3").children(
                  ...attached.map((item, index) => {
                    const isFirst = index === 0;
                    const isLast = index === attached.length - 1;
                    const missingLogo = item.sponsor.logo_url === null && item.sponsor.dark_logo_url === null;

                    return h.div.key(item.id).children(
                      Card(h, {
                        class: "flex flex-col gap-4 p-4 sm:p-5",
                        children: [
                          h.div.class("flex flex-wrap items-center justify-between gap-3").children(
                            h.div.class("flex min-w-0 items-center gap-3.5").children(
                              h.span
                                .class("w-6 shrink-0 font-mono text-xs text-muted-foreground tabular-nums")
                                .children(position(item.position)),
                              h.div
                                .class(
                                  "flex h-12 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-black/[0.08] bg-[#fafaf8] p-2",
                                )
                                .children(
                                  item.sponsor.logo_url || item.sponsor.dark_logo_url
                                    ? h.img
                                        .attr("src", item.sponsor.logo_url ?? item.sponsor.dark_logo_url ?? "")
                                        .attr("alt", item.sponsor.name)
                                        .class("max-h-full max-w-full object-contain")
                                    : IconPhoto(h, { size: 18, class: "text-black/30" }),
                                ),
                              h.div
                                .class("flex min-w-0 flex-col gap-0.5")
                                .children(
                                  h.div
                                    .class("flex flex-wrap items-center gap-2")
                                    .children(
                                      h.h3
                                        .class("truncate text-sm font-semibold text-foreground")
                                        .children(item.sponsor.name),
                                      item.featured
                                        ? h.span
                                            .class(
                                              "inline-flex items-center gap-1 rounded-full bg-golden-hour/15 px-2 py-0.5 text-[11px] font-medium text-golden-hour-ink",
                                            )
                                            .children(IconStarFilled(h, { size: 11 }), "Primary")
                                        : null,
                                      item.label
                                        ? h.span
                                            .class(
                                              "rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground",
                                            )
                                            .children(item.label)
                                        : null,
                                      missingLogo
                                        ? h.a
                                            .attr("href", libraryHref)
                                            .class(
                                              "rounded-full bg-safelight/12 px-2 py-0.5 text-[11px] font-medium text-safelight-ink no-underline hover:underline",
                                            )
                                            .children("Add logo in library")
                                        : null,
                                    ),
                                  item.sponsor.website_url
                                    ? h.span
                                        .class("truncate text-xs text-muted-foreground")
                                        .children(displayHost(item.sponsor.website_url))
                                    : null,
                                ),
                            ),
                            canWrite
                              ? h.div.class("flex items-center gap-1").children(
                                  UiButton(h, {
                                    variant: "ghost",
                                    class: "size-8 p-0 text-muted-foreground",
                                    disabled: isFirst || updatingPlacement,
                                    "aria-label": `Move ${item.sponsor.name} up`,
                                    onClick: EventSponsorsMessage.MoveSponsor({
                                      id: item.id,
                                      position: item.position - 1,
                                    }),
                                    children: IconArrowUp(h, { size: 15 }),
                                  }),
                                  UiButton(h, {
                                    variant: "ghost",
                                    class: "size-8 p-0 text-muted-foreground",
                                    disabled: isLast || updatingPlacement,
                                    "aria-label": `Move ${item.sponsor.name} down`,
                                    onClick: EventSponsorsMessage.MoveSponsor({
                                      id: item.id,
                                      position: item.position + 1,
                                    }),
                                    children: IconArrowDown(h, { size: 15 }),
                                  }),
                                  UiButton(h, {
                                    variant: "ghost",
                                    class: `size-8 p-0 ${item.featured ? "text-golden-hour-ink" : "text-muted-foreground"}`,
                                    "aria-label": item.featured
                                      ? `Remove primary highlight from ${item.sponsor.name}`
                                      : `Highlight ${item.sponsor.name} as primary`,
                                    onClick: EventSponsorsMessage.ToggleFeatured({
                                      id: item.id,
                                      featured: !item.featured,
                                    }),
                                    children: item.featured
                                      ? IconStarFilled(h, { size: 15 })
                                      : IconStar(h, { size: 15 }),
                                  }),
                                  UiButton(h, {
                                    variant: "ghost",
                                    class: "h-8 px-2 text-xs text-muted-foreground",
                                    onClick: EventSponsorsMessage.OpenEditPlacement({ item }),
                                    children: [IconPencil(h, { size: 13 }), item.label ? "Edit label" : "Add label"],
                                  }),
                                  UiButton(h, {
                                    variant: "ghost",
                                    class: "size-8 p-0 text-muted-foreground hover:text-destructive",
                                    "aria-label": `Remove ${item.sponsor.name} from event`,
                                    onClick: EventSponsorsMessage.RequestDetach({
                                      id: item.id,
                                      name: item.sponsor.name,
                                    }),
                                    children: IconTrash(h, { size: 15 }),
                                  }),
                                )
                              : null,
                          ),
                          h.div
                            .class("grid grid-cols-2 gap-3 border-t border-border/60 pt-3.5 sm:grid-cols-4")
                            .children(
                              ...SURFACE_OPTIONS.map((surface) => {
                                const checked = item[surface.field];
                                const switchId = `sponsor-${item.id}-${surface.field}`;

                                return h.div
                                  .key(surface.field)
                                  .class("flex items-center justify-between gap-2 rounded-lg bg-muted/45 px-3 py-2")
                                  .children(
                                    h.label
                                      .attr("for", switchId)
                                      .class("cursor-pointer text-xs font-medium text-foreground")
                                      .children(surface.label),
                                    UiSwitch(h, {
                                      id: switchId,
                                      checked,
                                      disabled: !canWrite,
                                      "aria-label": `Show ${item.sponsor.name} on ${surface.label}`,
                                      onToggle: (nextChecked) =>
                                        EventSponsorsMessage.ToggleSurface({
                                          id: item.id,
                                          field: surface.field,
                                          checked: nextChecked,
                                        }),
                                    }),
                                  );
                              }),
                            ),
                        ],
                      }),
                    );
                  }),
                ),
            h.div
              .class(
                "flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground",
              )
              .children(
                h.span.children(
                  "Per-topic sponsors can be assigned on individual topics. Print layout lives in Contact sheets.",
                ),
                h.div.class("flex items-center gap-3").children(
                  h.a
                    .attr("href", topicsHref)
                    .class("inline-flex items-center gap-1 font-medium text-foreground no-underline hover:underline")
                    .children("Topics", IconArrowUpRight(h, { size: 13 })),
                  h.a
                    .attr("href", contactSheetsHref)
                    .class("inline-flex items-center gap-1 font-medium text-foreground no-underline hover:underline")
                    .children("Contact sheets", IconArrowUpRight(h, { size: 13 })),
                ),
              ),
            canWrite
              ? FormDialogView(h, {
                  key: "event-add-sponsor-dialog",
                  open: model.addOpen,
                  title: model.creatingNew ? "New organization sponsor" : "Add sponsor to event",
                  description: model.creatingNew
                    ? "Creates the sponsor in your organization library and adds it to this event."
                    : "Choose a partner from your organization library.",
                  onOpenChange: (open) => EventSponsorsMessage.SetAddOpen({ open }),
                  children: model.creatingNew
                    ? h.form
                        .class("flex flex-col gap-4")
                        .on("submit", EventSponsorsMessage.SubmittedNewSponsor())
                        .children(
                          UiField(h, {
                            id: "event-new-sponsor-name",
                            label: "Name",
                            children: UiInput(h, {
                              id: "event-new-sponsor-name",
                              autofocus: true,
                              autocomplete: "off",
                              required: true,
                              maxLength: 100,
                              placeholder: "Scandinavian Photo",
                              value: model.newName,
                              onInput: (name) => EventSponsorsMessage.UpdatedNewName({ name }),
                            }),
                          }),
                          UiField(h, {
                            id: "event-new-sponsor-website",
                            label: "Website (optional)",
                            error: model.addError,
                            children: UiInput(h, {
                              id: "event-new-sponsor-website",
                              autocomplete: "off",
                              maxLength: 500,
                              placeholder: "https://scandinavianphoto.se",
                              value: model.newWebsite,
                              invalid: model.addError !== null,
                              onInput: (website) => EventSponsorsMessage.UpdatedNewWebsite({ website }),
                            }),
                          }),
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
                                sponsorName: model.newName,
                                variant: "light",
                                existingUrl: null,
                                existingContentType: null,
                                stagedFile: model.newLightLogo.file,
                                stagedContentType: model.newLightLogo.contentType,
                                removed: false,
                                disabled: h.isRunning(SaveSponsor) || h.isRunning(AttachCompetitionSponsor),
                                canWrite: canCreateOrgSponsor,
                                onPickFile: (file) => EventSponsorsMessage.PickedNewLogo({ variant: "light", file }),
                                onRemove: EventSponsorsMessage.RemovedNewLogo({ variant: "light" }),
                              }),
                              SponsorLogoSlot(h, {
                                sponsorName: model.newName,
                                variant: "dark",
                                existingUrl: null,
                                existingContentType: null,
                                stagedFile: model.newDarkLogo.file,
                                stagedContentType: model.newDarkLogo.contentType,
                                removed: false,
                                disabled: h.isRunning(SaveSponsor) || h.isRunning(AttachCompetitionSponsor),
                                canWrite: canCreateOrgSponsor,
                                onPickFile: (file) => EventSponsorsMessage.PickedNewLogo({ variant: "dark", file }),
                                onRemove: EventSponsorsMessage.RemovedNewLogo({ variant: "dark" }),
                              }),
                            ),
                            FormError(h, model.newLogoError),
                          ),
                          h.div.class("flex items-center justify-between gap-2 border-t border-border pt-4").children(
                            availableOrgSponsors.length > 0
                              ? UiButton(h, {
                                  type: "button",
                                  variant: "ghost",
                                  onClick: EventSponsorsMessage.ToggleCreateNew({ open: false }),
                                  children: "Back to library",
                                })
                              : h.span(),
                            UiButton(h, {
                              type: "submit",
                              variant: "solid",
                              disabled:
                                !model.newName.trim() ||
                                h.isRunning(SaveSponsor) ||
                                h.isRunning(AttachCompetitionSponsor),
                              pending: h.isRunning(SaveSponsor) || h.isRunning(AttachCompetitionSponsor),
                              children: "Create & add",
                            }),
                          ),
                        )
                    : h.div.class("flex flex-col gap-4").children(
                        availableOrgSponsors.length === 0
                          ? h.p
                              .class("text-sm text-muted-foreground")
                              .children(
                                orgSponsors.length === 0
                                  ? "Your organization doesn't have any sponsors in its library yet."
                                  : "Every sponsor in your organization library is already attached to this event.",
                              )
                          : h.ul.class("flex max-h-72 flex-col gap-2 overflow-y-auto").children(
                              ...availableOrgSponsors.map((sponsor) =>
                                h.li
                                  .key(sponsor.id)
                                  .class(
                                    "flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-2.5",
                                  )
                                  .children(
                                    h.div.class("flex min-w-0 items-center gap-3").children(
                                      h.div
                                        .class(
                                          "flex h-9 w-16 shrink-0 items-center justify-center rounded-md border border-black/[0.08] bg-[#fafaf8] p-1.5",
                                        )
                                        .children(
                                          sponsor.logo_url || sponsor.dark_logo_url
                                            ? h.img
                                                .attr("src", sponsor.logo_url ?? sponsor.dark_logo_url ?? "")
                                                .attr("alt", sponsor.name)
                                                .class("max-h-full max-w-full object-contain")
                                            : IconPhoto(h, { size: 15, class: "text-black/30" }),
                                        ),
                                      h.span
                                        .class("truncate text-sm font-medium text-foreground")
                                        .children(sponsor.name),
                                    ),
                                    UiButton(h, {
                                      variant: "outline",
                                      class: "h-8 shrink-0 px-3 text-xs",
                                      pending: model.attachingSponsorId === sponsor.id,
                                      disabled: model.attachingSponsorId !== null,
                                      onClick: EventSponsorsMessage.PickAttachSponsor({ sponsorId: sponsor.id }),
                                      children: "Add",
                                    }),
                                  ),
                              ),
                            ),
                        FormError(h, model.addError),
                        canCreateOrgSponsor
                          ? h.div.class("flex items-center justify-between gap-2 border-t border-border pt-3").children(
                              h.a
                                .attr("href", libraryHref)
                                .class("text-xs text-muted-foreground hover:text-foreground")
                                .children("Open library"),
                              UiButton(h, {
                                variant: "solid",
                                class: "h-8 px-3 text-xs",
                                onClick: EventSponsorsMessage.ToggleCreateNew({ open: true }),
                                children: [IconPlus(h, { size: 13 }), "New sponsor"],
                              }),
                            )
                          : null,
                      ),
                })
              : null,
            canWrite
              ? FormDialogView(h, {
                  key: "edit-placement-label-dialog",
                  open: editingItem !== null,
                  title: editingItem ? `Role label for ${editingItem.sponsor.name}` : "",
                  description:
                    'Optional short caption shown next to the logo, such as "Main partner" or "Prize sponsor".',
                  onOpenChange: (open) => EventSponsorsMessage.SetEditPlacementOpen({ open }),
                  children: h.form
                    .class("flex flex-col gap-5")
                    .on("submit", EventSponsorsMessage.SubmittedEditPlacement())
                    .children(
                      UiField(h, {
                        id: "sponsor-placement-label",
                        label: "Label",
                        error: model.editError,
                        children: UiInput(h, {
                          id: "sponsor-placement-label",
                          autofocus: true,
                          autocomplete: "off",
                          maxLength: 60,
                          placeholder: "Main partner",
                          value: model.editLabel,
                          onInput: (label) => EventSponsorsMessage.UpdatedEditLabel({ label }),
                        }),
                      }),
                      h.div.class("flex justify-end gap-2").children(
                        UiButton(h, {
                          type: "submit",
                          variant: "solid",
                          pending: h.isRunning(UpdateCompetitionSponsor),
                          children: "Save label",
                        }),
                      ),
                    ),
                })
              : null,
            ConfirmDialogView(h, {
              key: "detach-event-sponsor-dialog",
              open: model.detaching !== null,
              title: model.detaching ? `Remove ${model.detaching.name} from this event?` : "",
              description: "It stays in your organization library and can be added back anytime.",
              action: "Remove from event",
              pending: h.isRunning(DetachCompetitionSponsor),
              error: model.detachError,
              onOpenChange: (open) => EventSponsorsMessage.SetDetachOpen({ open }),
              onConfirm: EventSponsorsMessage.ConfirmDetach(),
            }),
          );
        },
      },
    ),
});
