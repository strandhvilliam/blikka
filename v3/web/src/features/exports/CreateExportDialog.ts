import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { Select } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import type { Class } from "@/api/classes.ts";
import { ApiError, errorText, trustedJson } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import {
  CreateExport,
  type ExportLayout,
  ExportLayoutSchema,
  type ExportScope,
  type ExportWithToken,
} from "@/api/exports.ts";
import type { Round } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { IconCheck, IconCopy, IconDownload } from "@/components/icons.ts";
import { UiButton, UiCheckbox, UiSegmentedControl } from "@/components/ui/kit.ts";
import { CopyText, toastSuccess } from "@/components/ui/toast.ts";
import { plural, position } from "@/lib/format.ts";
import { meta } from "@/lib/meta.ts";
import {
  buildCliPullCommand,
  buildExportTreePreview,
  formatExportBytes,
  sampleParticipantReference,
} from "./ExportsPage.logic.ts";

const SelectableScope = Schema.Literals(["all", "class", "topic", "round"]);

type SelectableScope = typeof SelectableScope.Type;

type ScopeOption = {
  readonly value: string;
  readonly label: string;
};

const ResetCopiedTimer = Command.make("exports/ResetCopied", { mode: "switch" }, () => Effect.sleep("1500 millis"));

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
      label: `${position(entry.position)}. ${entry.name}`,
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

const CreatedExportSchema = Schema.Struct({
  token: Schema.String,
  fileCount: Schema.Int,
  byteSize: Schema.Int,
});

const CreateExportModel = Schema.Struct({
  scope: SelectableScope,
  scopeId: Schema.NullOr(Schema.String),
  scopeMenuOpen: Schema.Boolean,
  layout: ExportLayoutSchema,
  includeMetadataCsv: Schema.Boolean,
  anonymize: Schema.Boolean,
  includeContactSheets: Schema.Boolean,
  creating: Schema.Boolean,
  createError: Schema.NullOr(Schema.String),
  created: Schema.NullOr(CreatedExportSchema),
  copied: Schema.Boolean,
  hasCopied: Schema.Boolean,
});

const initialModel = (): typeof CreateExportModel.Type => ({
  scope: "all",
  scopeId: null,
  scopeMenuOpen: false,
  layout: "by_participant",
  includeMetadataCsv: true,
  anonymize: false,
  includeContactSheets: false,
  creating: false,
  createError: null,
  created: null,
  copied: false,
  hasCopied: false,
});

const CreateExportMessage = UiSchema.TaggedEnum({
  Reset: {},
  OpenChanged: { open: Schema.Boolean },
  RequestClose: {},
  SetScope: { scope: SelectableScope },
  SetScopeId: { scopeId: Schema.NullOr(Schema.String) },
  SetScopeMenuOpen: { open: Schema.Boolean },
  SetLayout: { layout: ExportLayoutSchema },
  ToggleMetadataCsv: {},
  ToggleAnonymize: {},
  ToggleContactSheets: {},
  Submit: {},
  Created: { result: trustedJson<ExportWithToken>() },
  CreateFailed: { error: ApiError },
  CopyCommand: { command: Schema.String },
  FinishedCopy: { copied: Schema.Boolean },
  ResetCopied: {},
});

const CreateExportEvents = UiSchema.TaggedEnum({
  Closed: {},
});

export const CreateExportDialog = Html.component({
  name: "CreateExportDialog",
  props: Schema.Struct({
    open: Schema.Boolean,
    competition: trustedJson<Competition>(),
    classes: trustedJson<ReadonlyArray<Class>>(),
    topics: trustedJson<ReadonlyArray<Topic>>(),
    rounds: trustedJson<ReadonlyArray<Round>>(),
  }),
  model: CreateExportModel,
  message: CreateExportMessage,
  events: CreateExportEvents,
}).make({
  init: initialModel,
  onPropsChange: (props, previous) => (props.open && !previous.open ? CreateExportMessage.Reset() : undefined),
  update: {
    Reset: () => initialModel(),
    OpenChanged: ($, { open }) => {
      if (open || $.model.creating) {
        return $.model;
      }

      return $.emit(CreateExportEvents.Closed());
    },
    RequestClose: ($) => ($.model.creating ? $.model : $.emit(CreateExportEvents.Closed())),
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
    ToggleMetadataCsv: ($) => $.evolve({ includeMetadataCsv: !$.model.includeMetadataCsv }),
    ToggleAnonymize: ($) => ($.model.includeMetadataCsv ? $.evolve({ anonymize: !$.model.anonymize }) : $.model),
    ToggleContactSheets: ($) => $.evolve({ includeContactSheets: !$.model.includeContactSheets }),
    Submit: ($) => {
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
          anonymize: $.model.includeMetadataCsv && $.model.anonymize,
          includeContactSheets: $.model.includeContactSheets,
          includeMetadataCsv: $.model.includeMetadataCsv,
        }).pipe(
          Command.match({
            onSuccess: (result) => CreateExportMessage.Created({ result }),
            onFailure: (error) => CreateExportMessage.CreateFailed({ error }),
          }),
        ),
      );
    },
    Created: ($, { result }) =>
      $.evolve({
        creating: false,
        createError: null,
        created: {
          token: result.token,
          fileCount: result.export.total_files,
          byteSize: result.export.total_bytes,
        },
        copied: false,
        hasCopied: false,
      }).run(toastSuccess("Export ready")),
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
    CopyCommand: ($, { command }) =>
      $.run(
        CopyText.make({
          text: command,
          toastTitle: "CLI command copied",
          errorTitle: "Could not copy command",
        }).pipe(Command.map((copied) => CreateExportMessage.FinishedCopy({ copied }))),
      ),
    FinishedCopy: ($, { copied }) =>
      copied
        ? $.evolve({ copied: true, hasCopied: true }).run(
            ResetCopiedTimer.make().pipe(Command.map(() => CreateExportMessage.ResetCopied())),
          )
        : $.model,
    ResetCopied: ($) => $.evolve({ copied: false }),
  },
  view: (h, model) => {
    const { open, competition, classes, topics, rounds } = h.props;
    const creating = model.creating;
    const scopeOptions = scopeOptionsFor(model.scope, classes, topics, rounds);

    const scopeChoices: ReadonlyArray<{ readonly value: SelectableScope; readonly label: string }> = [
      { value: "all", label: "All photos" },
      ...(classes.length > 0 ? [{ value: "class" as const, label: "Class" }] : []),
      ...(topics.length > 0 ? [{ value: "topic" as const, label: "Topic" }] : []),
      ...(rounds.length > 0 ? [{ value: "round" as const, label: "Round" }] : []),
    ];

    const layoutChoices: ReadonlyArray<{ readonly value: ExportLayout; readonly label: string }> = [
      { value: "by_participant", label: "By participant" },
      { value: "by_topic", label: "By topic" },
    ];

    const selectedClass = model.scope === "class" ? classes.find((entry) => entry.id === model.scopeId) : classes[0];
    const selectedTopic = model.scope === "topic" ? topics.find((entry) => entry.id === model.scopeId) : topics[0];
    const secondTopic = model.scope === "topic" ? null : (topics[1] ?? null);

    const refFormat = {
      referencePrefix: competition.reference_prefix,
      referenceDigits: competition.reference_digits,
    };

    const treeLines = buildExportTreePreview({
      slug: competition.slug,
      layout: model.layout,
      sampleClassName: selectedClass?.name ?? null,
      sampleReference: sampleParticipantReference(refFormat, 1),
      secondReference: sampleParticipantReference(refFormat, 2),
      sampleTopicPosition: selectedTopic ? position(selectedTopic.position) : "01",
      secondTopicPosition: secondTopic ? position(secondTopic.position) : null,
      includeMetadataCsv: model.includeMetadataCsv,
      anonymize: model.anonymize,
      includeContactSheets: model.includeContactSheets,
    });

    const created = model.created;

    const cliCommand =
      created !== null
        ? buildCliPullCommand({
            token: created.token,
            apiUrl: meta("api-url"),
          })
        : null;

    return FormDialogView(h, {
      key: "create-export-dialog",
      open,
      title: created !== null ? "Export ready" : "New CLI export",
      description:
        created !== null
          ? `${plural(created.fileCount, "file")}, ${formatExportBytes(created.byteSize)}, expires in 7 days.`
          : "Freeze submitted photos into a snapshot and mint a scoped download token for the Blikka CLI.",
      class: "max-w-2xl",
      disablePointerDismissal: created !== null,
      onOpenChange: (nextOpen) => CreateExportMessage.OpenChanged({ open: nextOpen }),
      children:
        cliCommand !== null
          ? h.div.class("flex flex-col gap-4").children(
              h.div.class("grain-panel flex flex-col gap-3 rounded-xl p-4").children(
                h.code
                  .class(
                    "block overflow-x-auto rounded-lg border border-border bg-card px-3.5 py-3 font-mono text-xs leading-relaxed whitespace-nowrap text-foreground select-all",
                  )
                  .children(cliCommand),
                h.div.class("flex flex-wrap items-center justify-between gap-3").children(
                  h.span
                    .class("text-xs text-muted-foreground")
                    .children("Shown once. Copy before closing this dialog."),
                  UiButton(h, {
                    variant: model.hasCopied ? "raised" : "solid",
                    class: "h-8 shrink-0 gap-1.5 px-3 text-xs",
                    onClick: CreateExportMessage.CopyCommand({ command: cliCommand }),
                    children: [
                      model.copied ? IconCheck(h, { size: 14 }) : IconCopy(h, { size: 14 }),
                      model.copied ? "Copied" : "Copy command",
                    ],
                  }),
                ),
              ),
              h.p
                .class("text-xs leading-relaxed text-muted-foreground")
                .children(
                  "Re-run the same command anytime to resume where it stopped and skip downloaded files. Add ",
                  h.code.class("font-mono text-[11px] text-foreground").children("--dry-run"),
                  " to preview paths first.",
                ),
              h.div.class("flex justify-end pt-1").children(
                UiButton(h, {
                  variant: model.hasCopied ? "solid" : "outline",
                  onClick: CreateExportMessage.RequestClose(),
                  children: "Done",
                }),
              ),
            )
          : h.form
              .on("submit", CreateExportMessage.Submit())
              .class("flex flex-col gap-5")
              .children(
                scopeChoices.length > 1
                  ? h.div.class("flex flex-col gap-2").children(
                      h.div
                        .attr("id", "export-scope-label")
                        .class("text-xs font-medium text-muted-foreground")
                        .children("Scope"),
                      UiSegmentedControl<typeof CreateExportMessage.Type, SelectableScope>(h, {
                        key: "export-scope-control",
                        value: model.scope,
                        disabled: creating,
                        "aria-labelledby": "export-scope-label",
                        class: "w-full",
                        itemClass: "flex-1",
                        options: scopeChoices,
                        onChange: (scope) => CreateExportMessage.SetScope({ scope }),
                      }),
                      model.scope !== "all" && scopeOptions.length > 0
                        ? h.div
                            .attr("data-slot", "field")
                            .class("pt-1")
                            .children(
                              Select(h, {
                                key: `export-scope-target-${model.scope}`,
                                props: {
                                  open: model.scopeMenuOpen,
                                  sideOffset: 6,
                                  value: model.scopeId ?? "",
                                  items: scopeOptions,
                                },
                                onEmit: {
                                  RequestedOpen: () => CreateExportMessage.SetScopeMenuOpen({ open: true }),
                                  RequestedClose: () => CreateExportMessage.SetScopeMenuOpen({ open: false }),
                                  Picked: ({ value }) =>
                                    Predicate.isString(value) && value !== ""
                                      ? CreateExportMessage.SetScopeId({ scopeId: value })
                                      : undefined,
                                  Settled: () => undefined,
                                },
                                view: (select) => {
                                  let triggerEl = h.button.attr("data-slot", "select-trigger");

                                  if (select.open) {
                                    triggerEl = triggerEl.attr("data-open", "");
                                  }

                                  return h.div.style({ display: "contents" }).children(
                                    select
                                      .label(h.div.attr("data-slot", "field-label").class("sr-only"))
                                      .children(scopeTargetLabel(model.scope)),
                                    select
                                      .trigger(triggerEl)
                                      .children(
                                        select.value(h.span.attr("data-slot", "select-value").class("truncate")),
                                      ),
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
                    )
                  : null,
                h.div.class("flex flex-col gap-2").children(
                  h.div
                    .attr("id", "export-layout-label")
                    .class("text-xs font-medium text-muted-foreground")
                    .children("Folder structure"),
                  UiSegmentedControl<typeof CreateExportMessage.Type, ExportLayout>(h, {
                    key: "export-layout-control",
                    value: model.layout,
                    disabled: creating,
                    "aria-labelledby": "export-layout-label",
                    class: "w-full",
                    itemClass: "flex-1",
                    options: layoutChoices,
                    onChange: (layout) => CreateExportMessage.SetLayout({ layout }),
                  }),
                  h.div
                    .attr("aria-label", "Output folder preview")
                    .class(
                      "overflow-x-auto rounded-xl border border-border bg-page px-3.5 py-2.5 font-mono text-[11px] leading-5",
                    )
                    .children(
                      ...treeLines.map((line, index) =>
                        h.div
                          .key(`tree-line-${String(index)}`)
                          .class("flex items-baseline gap-2 whitespace-pre")
                          .children(
                            h.span.class(index === 0 ? "text-muted-foreground" : "text-foreground").children(line.text),
                            line.note
                              ? h.span.class("font-sans text-[11px] text-muted-foreground").children(line.note)
                              : null,
                          ),
                      ),
                    ),
                ),
                h.div.class("flex flex-col gap-2").children(
                  h.div.class("text-xs font-medium text-muted-foreground").children("Include"),
                  h.div.class("flex flex-col divide-y divide-border rounded-xl border border-border bg-card").children(
                    h.div.class("flex flex-col").children(
                      h.label
                        .class(
                          `flex items-start gap-3 px-3.5 py-3 ${creating ? "opacity-60" : "cursor-pointer hover:bg-muted/35"}`,
                        )
                        .children(
                          UiCheckbox(h, {
                            key: "export-include-csv",
                            checked: model.includeMetadataCsv,
                            disabled: creating,
                            "aria-label": "Include submissions.csv",
                            class: "mt-0.5 shrink-0",
                            onToggle: CreateExportMessage.ToggleMetadataCsv(),
                          }),
                          h.span
                            .class("flex min-w-0 flex-col gap-0.5")
                            .children(
                              h.span.class("text-sm font-medium text-foreground").children("submissions.csv"),
                              h.span
                                .class("text-xs leading-relaxed text-muted-foreground")
                                .children("Photo paths, participant details, topic, and EXIF metadata."),
                            ),
                        ),
                      h.label
                        .class(
                          `flex items-start gap-3 border-t border-dashed border-border/80 bg-page/45 py-2.5 pe-3.5 ps-9 ${
                            !model.includeMetadataCsv || creating ? "opacity-50" : "cursor-pointer hover:bg-muted/35"
                          }`,
                        )
                        .children(
                          UiCheckbox(h, {
                            key: "export-anonymize",
                            checked: model.includeMetadataCsv && model.anonymize,
                            disabled: creating || !model.includeMetadataCsv,
                            "aria-label": "Omit participant names and emails",
                            class: "mt-0.5 shrink-0",
                            onToggle: CreateExportMessage.ToggleAnonymize(),
                          }),
                          h.span
                            .class("flex min-w-0 flex-col gap-0.5")
                            .children(
                              h.span
                                .class("text-xs font-medium text-foreground")
                                .children("Omit participant names and emails"),
                              h.span
                                .class("text-xs leading-relaxed text-muted-foreground")
                                .children("Keep reference numbers only in submissions.csv."),
                            ),
                        ),
                    ),
                    h.label
                      .class(
                        `flex items-start gap-3 px-3.5 py-3 ${creating ? "opacity-60" : "cursor-pointer hover:bg-muted/35"}`,
                      )
                      .children(
                        UiCheckbox(h, {
                          key: "export-include-sheets",
                          checked: model.includeContactSheets,
                          disabled: creating,
                          "aria-label": "Include ready PDF contact sheets",
                          class: "mt-0.5 shrink-0",
                          onToggle: CreateExportMessage.ToggleContactSheets(),
                        }),
                        h.span
                          .class("flex min-w-0 flex-col gap-0.5")
                          .children(
                            h.span.class("text-sm font-medium text-foreground").children("Ready PDF contact sheets"),
                            h.span
                              .class("text-xs leading-relaxed text-muted-foreground")
                              .children("Bundle generated contact sheets for matching participants."),
                          ),
                      ),
                  ),
                ),
                FormError(h, model.createError),
                h.div.class("flex items-center justify-end gap-2 pt-1").children(
                  UiButton(h, {
                    variant: "ghost",
                    disabled: creating,
                    onClick: CreateExportMessage.RequestClose(),
                    children: "Cancel",
                  }),
                  UiButton(h, {
                    type: "submit",
                    variant: "solid",
                    pending: creating,
                    children: [IconDownload(h, { size: 15 }), "Create export"],
                  }),
                ),
              ),
    });
  },
});
