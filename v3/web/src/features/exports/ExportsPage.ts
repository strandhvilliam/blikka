import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import { Select } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { type Class, ClassesQuery } from "@/api/classes.ts";
import { ApiError, errorText, trustedJson } from "@/api/client.ts";
import { type Competition, CompetitionQuery } from "@/api/competitions.ts";
import {
  CompetitionExportsQuery,
  CreateExport,
  type ExportLayout,
  ExportLayoutSchema,
  type ExportScope,
  type ExportSummary,
  type ExportWithToken,
  RevokeExport,
} from "@/api/exports.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { type Round, RoundsQuery } from "@/api/rounds.ts";
import { type Topic, TopicsQuery } from "@/api/topics.ts";
import { ChoiceCards } from "@/components/ChoiceCards.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { FormError } from "@/components/FormError.ts";
import { IconCheck, IconCopy, IconDownload, IconTrash } from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { Section } from "@/components/Section.ts";
import { UiButton, UiSwitch } from "@/components/ui/kit.ts";
import { copyWithToast, toastError, toastSuccess } from "@/components/ui/toast.ts";
import { meta } from "@/lib/meta.ts";
import { NowShared } from "@/lib/now.ts";
import {
  buildCliPullCommand,
  describeExportScope,
  formatExportBytes,
  isExportExpired,
  layoutLabel,
} from "./ExportsPage.logic.ts";

const formatShortDate = (iso: string): string => {
  const date = new Date(iso);

  if (Number.isNaN(date.getTime())) {
    return iso;
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
};

const SelectableScope = Schema.Literals(["all", "class", "topic", "round"]);

type SelectableScope = typeof SelectableScope.Type;

const RetryExportsCommand = Command.make(
  "exports/RetryPage",
  { args: { organizationId: Schema.String, competitionId: Schema.String } },
  ({ organizationId, competitionId }) =>
    Effect.all(
      [
        OrganizationQuery.invalidate({ id: organizationId }),
        CompetitionQuery.invalidate({ id: competitionId }),
        CompetitionExportsQuery.invalidate({ competitionId }),
        ClassesQuery.invalidate({ competitionId }),
        TopicsQuery.invalidate({ competitionId }),
        RoundsQuery.invalidate({ competitionId }),
      ],
      { discard: true, concurrency: 4 },
    ).pipe(Effect.as(Component.noop)),
);

const ExportWorkbenchMessage = UiSchema.TaggedEnum({
  SetScope: { scope: SelectableScope },
  SetScopeId: { scopeId: Schema.NullOr(Schema.String) },
  SetScopeMenuOpen: { open: Schema.Boolean },
  SetLayout: { layout: ExportLayoutSchema },
  SetAnonymize: { value: Schema.Boolean },
  SetIncludeContactSheets: { value: Schema.Boolean },
  SetIncludeMetadataCsv: { value: Schema.Boolean },
  SubmitCreate: {},
  Created: { result: trustedJson<ExportWithToken>() },
  CreateFailed: { error: ApiError },
  CopyCommand: { command: Schema.String },
  DismissCreated: {},
  AskRevoke: { exportId: Schema.String },
  SetRevokeOpen: { open: Schema.Boolean },
  ConfirmRevoke: {},
  Revoked: {},
  RevokeFailed: { error: ApiError },
});

type ScopeOption = {
  readonly value: string;
  readonly label: string;
};

const scopeOptionsFor = (
  scope: SelectableScope,
  classes: ReadonlyArray<Class>,
  topics: ReadonlyArray<Topic>,
  rounds: ReadonlyArray<Round>,
): ReadonlyArray<ScopeOption> => {
  if (scope === "class") {
    return classes.map((entry) => ({ value: entry.id, label: entry.name }));
  }

  if (scope === "topic") {
    return topics.map((entry) => ({
      value: entry.id,
      label: `${String(entry.position).padStart(2, "0")}. ${entry.name}`,
    }));
  }

  if (scope === "round") {
    return rounds.map((entry) => ({ value: entry.id, label: entry.name }));
  }

  return [];
};

const scopeTargetLabel = (scope: SelectableScope): string => {
  if (scope === "class") {
    return "Class";
  }

  if (scope === "topic") {
    return "Topic";
  }

  return "Judging round";
};

const ExportWorkbenchModel = Schema.Struct({
  scope: SelectableScope,
  scopeId: Schema.NullOr(Schema.String),
  scopeMenuOpen: Schema.Boolean,
  layout: ExportLayoutSchema,
  anonymize: Schema.Boolean,
  includeContactSheets: Schema.Boolean,
  includeMetadataCsv: Schema.Boolean,
  creating: Schema.Boolean,
  createError: Schema.NullOr(Schema.String),
  latestToken: Schema.NullOr(Schema.String),
  latestFileCount: Schema.NullOr(Schema.Int),
  latestByteSize: Schema.NullOr(Schema.Int),
  revokeId: Schema.NullOr(Schema.String),
  revoking: Schema.Boolean,
  revokeError: Schema.NullOr(Schema.String),
});

const ExportWorkbench = Html.component({
  name: "ExportWorkbench",
  props: Schema.Struct({
    competition: trustedJson<Competition>(),
    exportsList: trustedJson<ReadonlyArray<ExportSummary>>(),
    classes: trustedJson<ReadonlyArray<Class>>(),
    topics: trustedJson<ReadonlyArray<Topic>>(),
    rounds: trustedJson<ReadonlyArray<Round>>(),
  }),
  model: ExportWorkbenchModel,
  message: ExportWorkbenchMessage,
  reads: {
    now: NowShared,
  },
}).make({
  init: () => ({
    scope: "all" as const,
    scopeId: null,
    scopeMenuOpen: false,
    layout: "by_participant" as const,
    anonymize: false,
    includeContactSheets: false,
    includeMetadataCsv: true,
    creating: false,
    createError: null,
    latestToken: null,
    latestFileCount: null,
    latestByteSize: null,
    revokeId: null,
    revoking: false,
    revokeError: null,
  }),
  update: {
    SetScope: ($, { scope }) => {
      const options = scopeOptionsFor(scope, $.props.classes, $.props.topics, $.props.rounds);
      const nextScopeId = scope === "all" ? null : (options[0]?.value ?? null);

      return $.evolve({
        scope,
        scopeId: nextScopeId,
        scopeMenuOpen: false,
        createError: null,
      });
    },
    SetScopeId: ($, { scopeId }) => $.evolve({ scopeId, scopeMenuOpen: false, createError: null }),
    SetScopeMenuOpen: ($, { open }) => $.evolve({ scopeMenuOpen: open }),
    SetLayout: ($, { layout }) => $.evolve({ layout }),
    SetAnonymize: ($, { value }) => $.evolve({ anonymize: value }),
    SetIncludeContactSheets: ($, { value }) => $.evolve({ includeContactSheets: value }),
    SetIncludeMetadataCsv: ($, { value }) => $.evolve({ includeMetadataCsv: value }),
    SubmitCreate: ($) => {
      if ($.model.creating) {
        return $.model;
      }

      if ($.model.scope !== "all" && $.model.scopeId === null) {
        return $.evolve({ createError: `Select a ${scopeTargetLabel($.model.scope).toLowerCase()} first.` });
      }

      const scope: ExportScope = $.model.scope;
      const layout: ExportLayout = $.model.layout;

      return $.evolve({ creating: true, createError: null }).run(
        CreateExport.make({
          competitionId: $.props.competition.id,
          scope,
          scopeId: $.model.scopeId,
          layout,
          anonymize: $.model.anonymize,
          includeContactSheets: $.model.includeContactSheets,
          includeMetadataCsv: $.model.includeMetadataCsv,
        }).pipe(
          Command.match({
            onSuccess: (result) => ExportWorkbenchMessage.Created({ result }),
            onFailure: (error) => ExportWorkbenchMessage.CreateFailed({ error }),
          }),
        ),
      );
    },
    Created: ($, { result }) =>
      $.evolve({
        creating: false,
        createError: null,
        latestToken: result.token,
        latestFileCount: result.export.total_files,
        latestByteSize: result.export.total_bytes,
      }).run(toastSuccess("Export ready", "Copy the CLI command below to start downloading.")),
    CreateFailed: ($, { error }) =>
      $.evolve({
        creating: false,
        createError: errorText(
          error,
          {
            ExportEmpty: "No submitted photos match this selection yet.",
            ExportInvalidScope: "Select a valid scope before creating an export.",
            PermissionDenied: "You do not have permission to export photos for this event.",
          },
          "Could not create export.",
        ),
      }),
    CopyCommand: ($, { command }) => $.run(copyWithToast(command, "CLI command copied")),
    DismissCreated: ($) => $.evolve({ latestToken: null, latestFileCount: null, latestByteSize: null }),
    AskRevoke: ($, { exportId }) => $.evolve({ revokeId: exportId, revokeError: null }),
    SetRevokeOpen: ($, { open }) =>
      open || $.model.revoking ? $.model : $.evolve({ revokeId: null, revokeError: null }),
    ConfirmRevoke: ($) => {
      if ($.model.revoking || $.model.revokeId === null) {
        return $.model;
      }

      return $.evolve({ revoking: true, revokeError: null }).run(
        RevokeExport.make({ id: $.model.revokeId }).pipe(
          Command.match({
            onSuccess: () => ExportWorkbenchMessage.Revoked(),
            onFailure: (error) => ExportWorkbenchMessage.RevokeFailed({ error }),
          }),
        ),
      );
    },
    Revoked: ($) =>
      $.evolve({
        revokeId: null,
        revoking: false,
        revokeError: null,
      }).run(toastSuccess("Export revoked")),
    RevokeFailed: ($, { error }) =>
      $.evolve({
        revoking: false,
        revokeError: errorText(
          error,
          {
            ExportNotFound: "This export was already revoked.",
            PermissionDenied: "You do not have permission to revoke exports.",
          },
          "Could not revoke export.",
        ),
      }).run(toastError("Could not revoke export")),
  },
  view: (h, model) => {
    const { competition, exportsList, classes, topics, rounds } = h.props;

    const nowMs = h.reads.now;
    const scopeOptions = scopeOptionsFor(model.scope, classes, topics, rounds);

    const activeScopeOptions: Array<{
      readonly value: SelectableScope;
      readonly label: string;
      readonly description: string;
    }> = [
      { value: "all", label: "All photos", description: "Every submitted photo in this event." },
      ...(classes.length > 0
        ? [{ value: "class" as const, label: "Single class", description: "Photos from one competition class." }]
        : []),
      ...(topics.length > 0
        ? [{ value: "topic" as const, label: "Single topic", description: "Submissions for one topic." }]
        : []),
      ...(rounds.length > 0
        ? [{ value: "round" as const, label: "Judging round", description: "Entries included in one round." }]
        : []),
    ];

    const cliCommand =
      model.latestToken !== null
        ? buildCliPullCommand({
            token: model.latestToken,
            competitionSlug: competition.slug,
            apiUrl: meta("api-url"),
          })
        : null;

    const revokingTarget = model.revokeId ? exportsList.find((item) => item.id === model.revokeId) : undefined;
    const lookups = { classes, topics, rounds };

    return h.div.class("flex flex-col gap-8").children(
      cliCommand !== null
        ? h.div.class("grain-panel flex flex-col gap-3 rounded-2xl p-5").children(
            h.div.class("flex flex-wrap items-start justify-between gap-3").children(
              h.div
                .class("flex flex-col gap-1")
                .children(
                  h.h2.class("text-sm font-semibold text-foreground").children("Export token created"),
                  h.p
                    .class("text-xs leading-relaxed text-muted-foreground")
                    .children(
                      `${(model.latestFileCount ?? 0).toLocaleString()} files (${formatExportBytes(model.latestByteSize ?? 0)}). This token is shown once and expires in 7 days.`,
                    ),
                ),
              UiButton(h, {
                variant: "ghost",
                onClick: ExportWorkbenchMessage.DismissCreated(),
                children: "Dismiss",
              }),
            ),
            h.div
              .class("flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5")
              .children(
                h.code.class("min-w-0 flex-1 overflow-x-auto font-mono text-xs text-foreground").children(cliCommand),
                UiButton(h, {
                  variant: "raised",
                  onClick: ExportWorkbenchMessage.CopyCommand({ command: cliCommand }),
                  children: [IconCopy(h, { size: 15 }), "Copy command"],
                }),
              ),
            h.p
              .class("text-xs text-muted-foreground")
              .children(
                "Re-running the same command resumes where it stopped and skips already-downloaded files. Add --dry-run to preview paths first.",
              ),
          )
        : null,
      Section(h, {
        id: "create-export",
        title: "New CLI export",
        description: "Freeze a snapshot of submitted photos and mint a scoped download token for the Blikka CLI.",
        children: [
          h.div.class("flex flex-col gap-2").children(
            h.div.attr("id", "export-scope-label").class("text-sm font-medium").children("What to export"),
            ChoiceCards(h, {
              idPrefix: "export-scope",
              labelledBy: "export-scope-label",
              value: model.scope,
              disabled: model.creating,
              options: activeScopeOptions,
              onChange: (scope) => ExportWorkbenchMessage.SetScope({ scope }),
            }),
          ),
          model.scope !== "all" && scopeOptions.length > 0
            ? h.div.attr("data-slot", "field").children(
                Select(h, {
                  key: `export-scope-target-${model.scope}`,
                  props: {
                    open: model.scopeMenuOpen,
                    value: model.scopeId ?? "",
                    items: scopeOptions,
                  },
                  onEmit: {
                    RequestedOpen: () => ExportWorkbenchMessage.SetScopeMenuOpen({ open: true }),
                    RequestedClose: () => ExportWorkbenchMessage.SetScopeMenuOpen({ open: false }),
                    Picked: ({ value }) =>
                      Predicate.isString(value) && value !== ""
                        ? ExportWorkbenchMessage.SetScopeId({ scopeId: value })
                        : undefined,
                    Settled: () => undefined,
                  },
                  view: (select) => {
                    let triggerEl = h.button.attr("data-slot", "select-trigger");

                    if (select.open) {
                      triggerEl = triggerEl.attr("data-open", "");
                    }

                    return h.div.style({ display: "contents" }).children(
                      select.label(h.div.attr("data-slot", "field-label")).children(scopeTargetLabel(model.scope)),
                      select
                        .trigger(triggerEl)
                        .children(select.value(h.span.attr("data-slot", "select-value").class("truncate"))),
                      select
                        .positioner(
                          h.div.style({
                            margin: "0",
                            border: "0",
                            padding: "0",
                            background: "transparent",
                            overflow: "visible",
                          }),
                        )
                        .children(
                          select.popup(h.div.attr("data-slot", "select-content")).children(
                            ...scopeOptions.map((item) =>
                              select
                                .item({
                                  element: h.div.key(item.value).attr("data-slot", "select-item"),
                                  value: item.value,
                                })
                                .children(
                                  h.span.class("truncate").children(item.label),
                                  select.selected === item.value
                                    ? IconCheck(h, { size: 15, class: "ms-auto shrink-0" })
                                    : null,
                                ),
                            ),
                          ),
                        ),
                    );
                  },
                }),
              )
            : null,
          h.div.class("flex flex-col gap-2").children(
            h.div.attr("id", "export-layout-label").class("text-sm font-medium").children("Folder structure"),
            ChoiceCards(h, {
              idPrefix: "export-layout",
              labelledBy: "export-layout-label",
              value: model.layout,
              disabled: model.creating,
              options: [
                {
                  value: "by_participant",
                  label: "By participant",
                  description: "Class / 0001 - Name / 01 - Topic.jpg",
                },
                {
                  value: "by_topic",
                  label: "By topic",
                  description: "01 - Topic / Class / 0001 - Name.jpg",
                },
              ],
              onChange: (layout) => ExportWorkbenchMessage.SetLayout({ layout }),
            }),
          ),
          h.div.class("flex flex-col divide-y divide-border rounded-xl border border-border bg-card").children(
            h.div.class("flex items-center justify-between gap-4 px-4 py-3.5").children(
              h.div
                .class("flex flex-col gap-0.5")
                .children(
                  h.span
                    .attr("id", "export-anonymize-label")
                    .class("text-sm font-medium text-foreground")
                    .children("Anonymize participant names"),
                  h.span
                    .class("text-xs text-muted-foreground")
                    .children("Use reference numbers only in folder names, file names, and CSV rows."),
                ),
              UiSwitch(h, {
                checked: model.anonymize,
                disabled: model.creating,
                "aria-labelledby": "export-anonymize-label",
                onToggle: (value) => ExportWorkbenchMessage.SetAnonymize({ value }),
              }),
            ),
            h.div.class("flex items-center justify-between gap-4 px-4 py-3.5").children(
              h.div
                .class("flex flex-col gap-0.5")
                .children(
                  h.span
                    .attr("id", "export-csv-label")
                    .class("text-sm font-medium text-foreground")
                    .children("Include submissions.csv"),
                  h.span
                    .class("text-xs text-muted-foreground")
                    .children(
                      "Spreadsheet mapping every exported photo path to participant, topic, and EXIF metadata.",
                    ),
                ),
              UiSwitch(h, {
                checked: model.includeMetadataCsv,
                disabled: model.creating,
                "aria-labelledby": "export-csv-label",
                onToggle: (value) => ExportWorkbenchMessage.SetIncludeMetadataCsv({ value }),
              }),
            ),
            h.div.class("flex items-center justify-between gap-4 px-4 py-3.5").children(
              h.div
                .class("flex flex-col gap-0.5")
                .children(
                  h.span
                    .attr("id", "export-sheets-label")
                    .class("text-sm font-medium text-foreground")
                    .children("Include ready contact sheets"),
                  h.span
                    .class("text-xs text-muted-foreground")
                    .children("Bundle any generated PDF contact sheets for matching participants."),
                ),
              UiSwitch(h, {
                checked: model.includeContactSheets,
                disabled: model.creating,
                "aria-labelledby": "export-sheets-label",
                onToggle: (value) => ExportWorkbenchMessage.SetIncludeContactSheets({ value }),
              }),
            ),
          ),
          FormError(h, model.createError),
        ],
        footer: UiButton(h, {
          variant: "solid",
          pending: model.creating,
          onClick: ExportWorkbenchMessage.SubmitCreate(),
          children: [IconDownload(h, { size: 16 }), "Create export"],
        }),
      }),
      Section(h, {
        id: "active-exports",
        title: "Active exports",
        description: "Snapshots expire automatically after 7 days. Revoke a token to disable CLI access immediately.",
        children:
          exportsList.length === 0
            ? EmptyState(h, {
                icon: IconDownload,
                title: "No active exports",
                description: "Create an export above to generate a CLI download token.",
              })
            : h.ul.class("flex flex-col divide-y divide-border rounded-xl border border-border bg-card").children(
                ...exportsList.map((item) => {
                  const expired = isExportExpired(item, nowMs);

                  return h.li
                    .key(item.id)
                    .class("flex flex-wrap items-center justify-between gap-4 px-4 py-3.5")
                    .children(
                      h.div
                        .class("flex min-w-0 flex-1 flex-col gap-1")
                        .children(
                          h.div
                            .class("flex flex-wrap items-center gap-2")
                            .children(
                              h.span
                                .class("text-sm font-medium text-foreground")
                                .children(describeExportScope(item, lookups)),
                              h.span
                                .class("rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground")
                                .children(layoutLabel(item.layout)),
                              item.anonymize
                                ? h.span
                                    .class("rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground")
                                    .children("Anonymized")
                                : null,
                              expired
                                ? h.span
                                    .class("rounded-md bg-destructive/10 px-2 py-0.5 text-xs text-destructive")
                                    .children("Expired")
                                : null,
                            ),
                          h.p
                            .class("text-xs text-muted-foreground")
                            .children(
                              `${item.total_files.toLocaleString()} files · ${formatExportBytes(item.total_bytes)} · Expires ${formatShortDate(item.expires_at)}${item.last_accessed_at ? ` · Last pulled ${formatShortDate(item.last_accessed_at)}` : ""}`,
                            ),
                        ),
                      UiButton(h, {
                        variant: "ghost",
                        onClick: ExportWorkbenchMessage.AskRevoke({ exportId: item.id }),
                        children: [IconTrash(h, { size: 15 }), "Revoke"],
                      }),
                    );
                }),
              ),
      }),
      ConfirmDialogView(h, {
        key: "revoke-export-dialog",
        open: model.revokeId !== null,
        title: "Revoke export",
        description: revokingTarget
          ? `Revoke the token for ${describeExportScope(revokingTarget, lookups)} (${revokingTarget.total_files.toLocaleString()} files)? Any running CLI download using this token will stop.`
          : "Revoke this export token? Any running CLI download using this token will stop.",
        action: "Revoke export",
        pending: model.revoking,
        error: model.revokeError,
        onOpenChange: (open) => ExportWorkbenchMessage.SetRevokeOpen({ open }),
        onConfirm: ExportWorkbenchMessage.ConfirmRevoke(),
      }),
    );
  },
});

const ExportsPageMessage = UiSchema.TaggedEnum({
  Retried: {},
});

export const ExportsPage = Html.component({
  name: "ExportsPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    competitionId: Schema.String,
  }),
  model: Schema.Null,
  message: ExportsPageMessage,
  queries: {
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
    competition: {
      query: CompetitionQuery,
      args: ({ props }) => ({ id: props.competitionId }),
    },
    exportsList: {
      query: CompetitionExportsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    classes: {
      query: ClassesQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    topics: {
      query: TopicsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    rounds: {
      query: RoundsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
  },
}).make({
  init: () => null,
  update: {
    Retried: ($) =>
      $.run(
        RetryExportsCommand.make({
          organizationId: $.props.organizationId,
          competitionId: $.props.competitionId,
        }),
      ),
  },
  view: (h) =>
    AsyncResult.match(
      AsyncResult.all({
        organization: h.queries.organization,
        competition: h.queries.competition,
        exportsList: h.queries.exportsList,
        classes: h.queries.classes,
        topics: h.queries.topics,
        rounds: h.queries.rounds,
      }),
      {
        onInitial: () => RoutePending(h),
        onFailure: () => RouteError(h, ExportsPageMessage.Retried()),
        onSuccess: ({ value: { competition, exportsList, classes, topics, rounds } }) =>
          h.div.style({ display: "contents" }).children(
            PageHeader(h, {
              title: "Exports",
              description:
                "Download original event photos in bulk with the Blikka CLI. Exports freeze the current photo list and resume automatically if interrupted.",
            }),
            ExportWorkbench(h, {
              key: `exports-${competition.id}`,
              props: { competition, exportsList, classes, topics, rounds },
            }),
          ),
      },
    ),
});
