import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { errorText, trustedJson } from "@/api/client.ts";
import {
  ClearOrganizationTerms,
  type OrganizationTerms,
  type OrganizationTermsVersion,
  OrganizationTermsQuery,
  SaveOrganizationTerms,
} from "@/api/organizations.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { FormError } from "@/components/FormError.ts";
import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconClock,
  IconPencil,
  IconSparkles,
  IconTrash,
  IconUpload,
} from "@/components/icons.ts";
import { MarkdownContent } from "@/components/MarkdownContent.ts";
import { SideSheetView } from "@/components/SideSheet.ts";
import { UiButton, UiSegmentedControl, UiTextarea } from "@/components/ui/kit.ts";
import { organizerTermsTemplate } from "@/lib/blikkaTerms.ts";
import { plural } from "@/lib/format.ts";
import {
  readImportedTermsFile,
  resolveTermsLanguage,
  TERMS_IMPORT_ACCEPT,
  type TermsLanguage,
} from "@/lib/markdown.ts";

const TermsSnippetKind = Schema.Literals(["heading", "bold", "italic", "list", "link"]);

const OrgTermsMessage = UiSchema.TaggedEnum({
  ResetOrganization: {},
  StartedWriting: {},
  RequestedTemplate: {},
  ConfirmedTemplate: {},
  CanceledTemplate: {},
  PickedImportFile: { file: Schema.instanceOf(File) },
  LoadedImportFile: { markdown: Schema.String },
  FailedImportFile: { message: Schema.String },
  ConfirmedImport: {},
  CanceledImport: {},
  SwitchedLanguage: { language: Schema.Literals(["en", "sv"]) },
  SwitchedMode: { mode: Schema.Literals(["write", "preview"]) },
  EditedContent: { value: Schema.String },
  InsertedSnippet: { kind: TermsSnippetKind },
  DiscardedDraft: {},
  SubmittedSave: {},
  SucceededSave: { terms: trustedJson<OrganizationTerms>() },
  FailedSave: { message: Schema.String },
  SetClearOpen: { open: Schema.Boolean },
  ConfirmedClear: {},
  SucceededClear: { terms: trustedJson<OrganizationTerms>() },
  FailedClear: { message: Schema.String },
  SetHistoryOpen: { open: Schema.Boolean },
  SelectedHistoryVersion: { versionId: Schema.String },
  SwitchedHistoryLanguage: { language: Schema.Literals(["en", "sv"]) },
  RestoredHistoryVersion: { versionId: Schema.String },
});

const importErrorMessage = (reason: "unsupported" | "too_large" | "read_failed"): string => {
  switch (reason) {
    case "unsupported":
      return "Choose a .md or .txt file.";
    case "too_large":
      return "File must be 500 KB or smaller.";
    case "read_failed":
      return "Couldn't read that file. Try again.";
  }
};

const ImportTermsFileCommand = Command.make(
  "organization/ImportTermsFile",
  { args: { file: Schema.instanceOf(File) } },
  ({ file }) =>
    readImportedTermsFile(file).pipe(
      Effect.match({
        onSuccess: (markdown) => OrgTermsMessage.LoadedImportFile({ markdown }),
        onFailure: (error) => OrgTermsMessage.FailedImportFile({ message: importErrorMessage(error.reason) }),
      }),
    ),
);

const appendMarkdownSnippet = (current: string, kind: typeof TermsSnippetKind.Type): string => {
  const needsGap = current.length > 0 && !current.endsWith("\n");
  const separator = current.length === 0 ? "" : needsGap ? "\n\n" : current.endsWith("\n\n") ? "" : "\n";

  switch (kind) {
    case "heading":
      return `${current}${separator}## Section heading\n\n`;
    case "bold":
      return `${current}${current.length > 0 && !/\s$/.test(current) ? " " : ""}**important text**`;
    case "italic":
      return `${current}${current.length > 0 && !/\s$/.test(current) ? " " : ""}*emphasized text*`;
    case "list":
      return `${current}${separator}- First item\n- Second item\n`;
    case "link":
      return `${current}${current.length > 0 && !/\s$/.test(current) ? " " : ""}[Link text](https://example.com)`;
  }
};

const formatDateShort = (iso: string): string =>
  new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(iso));

const OrgTermsModel = Schema.Struct({
  editorOpen: Schema.Boolean,
  settledTerms: Schema.NullOr(trustedJson<OrganizationTerms>()),
  draftEn: Schema.NullOr(Schema.String),
  draftSv: Schema.NullOr(Schema.String),
  language: Schema.Literals(["en", "sv"]),
  mode: Schema.Literals(["write", "preview"]),
  savedFlash: Schema.Boolean,
  error: Schema.NullOr(Schema.String),
  templateConfirmOpen: Schema.Boolean,
  pendingImport: Schema.NullOr(Schema.String),
  clearOpen: Schema.Boolean,
  clearError: Schema.NullOr(Schema.String),
  historyOpen: Schema.Boolean,
  selectedHistoryId: Schema.NullOr(Schema.String),
  historyLanguage: Schema.NullOr(Schema.Literals(["en", "sv"])),
});

const emptyModel = (): typeof OrgTermsModel.Type => ({
  editorOpen: false,
  settledTerms: null,
  draftEn: null,
  draftSv: null,
  language: "en",
  mode: "write",
  savedFlash: false,
  error: null,
  templateConfirmOpen: false,
  pendingImport: null,
  clearOpen: false,
  clearError: null,
  historyOpen: false,
  selectedHistoryId: null,
  historyLanguage: null,
});

const resolveTermsSnapshot = (model: typeof OrgTermsModel.Type, queryValue: OrganizationTerms): OrganizationTerms => {
  if (model.settledTerms === null) {
    return queryValue;
  }

  return queryValue.versions.length > model.settledTerms.versions.length ? queryValue : model.settledTerms;
};

const currentDrafts = (model: typeof OrgTermsModel.Type, active: OrganizationTermsVersion | null) => ({
  en: model.draftEn ?? active?.content_en ?? "",
  sv: model.draftSv ?? active?.content_sv ?? "",
});

export const OrgTermsSection = Html.component({
  name: "OrgTermsSection",
  props: Schema.Struct({
    organizationId: Schema.String,
    organizationName: Schema.String,
    canWrite: Schema.Boolean,
  }),
  model: OrgTermsModel,
  message: OrgTermsMessage,
  queries: {
    terms: {
      query: OrganizationTermsQuery,
      args: ({ props }) => ({ organizationId: props.organizationId }),
    },
  },
}).make({
  init: emptyModel,
  onPropsChange: (props, previous) =>
    props.organizationId !== previous.organizationId ? OrgTermsMessage.ResetOrganization() : undefined,
  update: {
    ResetOrganization: ($) => $.set(emptyModel()),
    StartedWriting: ($) => $.evolve({ editorOpen: true, mode: "write", error: null, savedFlash: false }),
    RequestedTemplate: ($) => {
      const snapshot = AsyncResult.isSuccess($.queries.terms)
        ? resolveTermsSnapshot($.model, $.queries.terms.value)
        : null;

      const drafts = currentDrafts($.model, snapshot?.active ?? null);
      const hasText = drafts.en.trim().length > 0 || drafts.sv.trim().length > 0;

      if (hasText) {
        return $.evolve({ templateConfirmOpen: true, error: null });
      }

      const template = organizerTermsTemplate($.props.organizationName);

      return $.evolve({
        editorOpen: true,
        draftEn: template.en,
        draftSv: template.sv,
        mode: "write",
        savedFlash: false,
        error: null,
      });
    },
    ConfirmedTemplate: ($) => {
      const template = organizerTermsTemplate($.props.organizationName);

      return $.evolve({
        editorOpen: true,
        draftEn: template.en,
        draftSv: template.sv,
        mode: "write",
        templateConfirmOpen: false,
        savedFlash: false,
        error: null,
      });
    },
    CanceledTemplate: ($) => $.evolve({ templateConfirmOpen: false }),
    PickedImportFile: ($, { file }) => $.evolve({ error: null }).run(ImportTermsFileCommand.make({ file })),
    LoadedImportFile: ($, { markdown }) => {
      const snapshot = AsyncResult.isSuccess($.queries.terms)
        ? resolveTermsSnapshot($.model, $.queries.terms.value)
        : null;

      const drafts = currentDrafts($.model, snapshot?.active ?? null);
      const currentForLang = $.model.language === "en" ? drafts.en : drafts.sv;

      if (currentForLang.trim().length > 0 && currentForLang.trim() !== markdown.trim()) {
        return $.evolve({ pendingImport: markdown, error: null });
      }

      return $.evolve({
        editorOpen: true,
        ...($.model.language === "en" ? { draftEn: markdown } : { draftSv: markdown }),
        mode: "write",
        savedFlash: false,
        error: null,
      });
    },
    FailedImportFile: ($, { message }) => $.evolve({ error: message }),
    ConfirmedImport: ($) => {
      if ($.model.pendingImport === null) {
        return $.model;
      }

      const imported = $.model.pendingImport;

      return $.evolve({
        editorOpen: true,
        ...($.model.language === "en" ? { draftEn: imported } : { draftSv: imported }),
        pendingImport: null,
        mode: "write",
        savedFlash: false,
        error: null,
      });
    },
    CanceledImport: ($) => $.evolve({ pendingImport: null }),
    SwitchedLanguage: ($, { language }) => $.evolve({ language }),
    SwitchedMode: ($, { mode }) => $.evolve({ mode }),
    EditedContent: ($, { value }) =>
      $.evolve({
        ...($.model.language === "en" ? { draftEn: value } : { draftSv: value }),
        savedFlash: false,
        error: null,
      }),
    InsertedSnippet: ($, { kind }) => {
      const snapshot = AsyncResult.isSuccess($.queries.terms)
        ? resolveTermsSnapshot($.model, $.queries.terms.value)
        : null;

      const drafts = currentDrafts($.model, snapshot?.active ?? null);
      const current = $.model.language === "en" ? drafts.en : drafts.sv;
      const next = appendMarkdownSnippet(current, kind);

      return $.evolve({
        editorOpen: true,
        mode: "write",
        ...($.model.language === "en" ? { draftEn: next } : { draftSv: next }),
        savedFlash: false,
        error: null,
      });
    },
    DiscardedDraft: ($) =>
      $.evolve({
        draftEn: null,
        draftSv: null,
        editorOpen: false,
        mode: "write",
        savedFlash: false,
        error: null,
      }),
    SubmittedSave: ($) => {
      if (!AsyncResult.isSuccess($.queries.terms) || !$.props.canWrite) {
        return $.model;
      }

      const snapshot = resolveTermsSnapshot($.model, $.queries.terms.value);
      const drafts = currentDrafts($.model, snapshot.active);
      const contentEn = drafts.en.trim();
      const contentSv = drafts.sv.trim();

      if (!contentEn && !contentSv) {
        return $.evolve({ error: "Add terms in English, Swedish, or both before saving." });
      }

      return $.evolve({ error: null, savedFlash: false }).run(
        SaveOrganizationTerms.make({
          organizationId: $.props.organizationId,
          contentEn,
          contentSv,
        }).pipe(
          Command.match({
            onSuccess: (terms) => OrgTermsMessage.SucceededSave({ terms }),
            onFailure: (error) =>
              OrgTermsMessage.FailedSave({
                message: errorText(
                  error,
                  { OrganizationTermsEmpty: "Add terms in English, Swedish, or both before saving." },
                  "Couldn't save the terms. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    SucceededSave: ($, { terms }) =>
      $.evolve({
        settledTerms: terms,
        draftEn: null,
        draftSv: null,
        editorOpen: false,
        savedFlash: true,
        error: null,
      }),
    FailedSave: ($, { message }) => $.evolve({ error: message, savedFlash: false }),
    SetClearOpen: ($, { open }) => $.evolve({ clearOpen: open, clearError: null }),
    ConfirmedClear: ($) =>
      $.evolve({ clearError: null }).run(
        ClearOrganizationTerms.make({ organizationId: $.props.organizationId }).pipe(
          Command.match({
            onSuccess: (terms) => OrgTermsMessage.SucceededClear({ terms }),
            onFailure: () => OrgTermsMessage.FailedClear({ message: "Couldn't clear active terms. Try again." }),
          }),
        ),
      ),
    SucceededClear: ($, { terms }) =>
      $.evolve({
        settledTerms: terms,
        clearOpen: false,
        clearError: null,
        draftEn: null,
        draftSv: null,
        editorOpen: false,
        savedFlash: false,
        error: null,
      }),
    FailedClear: ($, { message }) => $.evolve({ clearError: message }),
    SetHistoryOpen: ($, { open }) => {
      const snapshot = AsyncResult.isSuccess($.queries.terms)
        ? resolveTermsSnapshot($.model, $.queries.terms.value)
        : null;

      const firstId =
        open && snapshot ? (snapshot.active?.id ?? snapshot.versions[0]?.id ?? null) : $.model.selectedHistoryId;

      return $.evolve({ historyOpen: open, selectedHistoryId: firstId, historyLanguage: null });
    },
    SelectedHistoryVersion: ($, { versionId }) => $.evolve({ selectedHistoryId: versionId, historyLanguage: null }),
    SwitchedHistoryLanguage: ($, { language }) => $.evolve({ historyLanguage: language }),
    RestoredHistoryVersion: ($, { versionId }) => {
      if (!AsyncResult.isSuccess($.queries.terms)) {
        return $.model;
      }

      const snapshot = resolveTermsSnapshot($.model, $.queries.terms.value);
      const target = snapshot.versions.find((entry) => entry.id === versionId);

      if (!target) {
        return $.model;
      }

      return $.evolve({
        editorOpen: true,
        draftEn: target.content_en,
        draftSv: target.content_sv,
        language: target.content_en.trim() ? "en" : "sv",
        mode: "write",
        historyOpen: false,
        savedFlash: false,
        error: null,
      });
    },
  },
  view: (h, model) => {
    const termsResult = h.queries.terms;
    const headingId = h.id("org-terms-heading");

    if (AsyncResult.isFailure(termsResult)) {
      return h.section
        .attr("aria-labelledby", headingId)
        .class(
          "grid grid-cols-1 items-start gap-x-10 gap-y-5 border-t border-border pt-8 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]",
        )
        .children(
          h.div
            .class("flex min-w-0 flex-col gap-1.5")
            .children(
              h.h2
                .attr("id", headingId)
                .class("text-[15px] leading-6 font-semibold tracking-[-0.01em]")
                .children("Event terms"),
            ),
          h.p.class("text-sm text-destructive").children("Couldn't load event terms."),
        );
    }

    if (!AsyncResult.isSuccess(termsResult)) {
      return h.section
        .attr("aria-labelledby", headingId)
        .class(
          "grid grid-cols-1 items-start gap-x-10 gap-y-5 border-t border-border pt-8 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]",
        )
        .children(
          h.div
            .class("flex min-w-0 flex-col gap-1.5")
            .children(
              h.h2
                .attr("id", headingId)
                .class("text-[15px] leading-6 font-semibold tracking-[-0.01em]")
                .children("Event terms"),
              h.p
                .class("text-sm leading-relaxed text-muted-foreground")
                .children("Shown to participants when they register for your events."),
            ),
          h.div.class("h-36 animate-pulse rounded-xl bg-muted/60"),
        );
    }

    const { active, versions, has_live_event: hasLiveEvent } = resolveTermsSnapshot(model, termsResult.value);
    const { canWrite, organizationName } = h.props;
    const drafts = currentDrafts(model, active);
    const baselineEn = (active?.content_en ?? "").trim();
    const baselineSv = (active?.content_sv ?? "").trim();
    const trimmedEn = drafts.en.trim();
    const trimmedSv = drafts.sv.trim();
    const isDirty = trimmedEn !== baselineEn || trimmedSv !== baselineSv;
    const isEmpty = trimmedEn.length === 0 && trimmedSv.length === 0;
    const saving = h.isRunning(SaveOrganizationTerms);
    const clearing = h.isRunning(ClearOrganizationTerms);
    const nextVersion = (versions[0]?.version ?? 0) + 1;
    const showEditor = active !== null || model.editorOpen || isDirty;
    const currentText = model.language === "en" ? drafts.en : drafts.sv;
    const hasEn = trimmedEn.length > 0;
    const hasSv = trimmedSv.length > 0;

    const selectedHistory =
      versions.find((entry) => entry.id === model.selectedHistoryId) ?? active ?? versions[0] ?? null;

    const resolvedHistory = selectedHistory
      ? resolveTermsLanguage(selectedHistory, model.historyLanguage ?? "en")
      : null;

    const toolbarBtnClass =
      "inline-flex h-7 cursor-pointer items-center rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40";

    const aside = h.div.class("flex flex-col gap-2.5 pt-2").children(
      active
        ? h.div
            .class("flex flex-col gap-1 rounded-lg border border-border/80 bg-muted/35 px-3 py-2.5 text-xs")
            .children(
              h.div
                .class("flex items-center justify-between gap-2")
                .children(
                  h.span
                    .class("inline-flex items-center gap-1.5 font-medium text-foreground")
                    .children(
                      h.span.attr("aria-hidden", "true").class("size-1.5 rounded-full bg-leaf"),
                      `Version ${active.version} active`,
                    ),
                  h.span
                    .class("font-mono text-[11px] text-muted-foreground")
                    .children(formatDateShort(active.created_at)),
                ),
              h.span
                .class("text-muted-foreground")
                .children(
                  active.accepted_count > 0
                    ? `Accepted by ${plural(active.accepted_count, "participant")}`
                    : "No registrations on this version yet",
                ),
            )
        : h.p
            .class("text-xs leading-relaxed text-muted-foreground")
            .children(
              "Optional. Without custom terms, participants accept Blikka's terms of service and privacy policy.",
            ),
      versions.length > 0
        ? h.div.children(
            UiButton(h, {
              variant: "ghost",
              class: "-ms-2 h-8 px-2 text-xs text-muted-foreground hover:text-foreground",
              onClick: OrgTermsMessage.SetHistoryOpen({ open: true }),
              children: [IconClock(h, { size: 14 }), `Version history (${versions.length})`],
            }),
          )
        : null,
    );

    const workspace = !showEditor
      ? h.div.class("flex flex-col gap-4 rounded-xl border border-dashed border-border bg-card/60 p-5").children(
          h.div
            .class("flex flex-col gap-1")
            .children(
              h.p.class("text-sm font-medium text-foreground").children("No organizer terms set yet"),
              h.p
                .class("text-sm leading-relaxed text-muted-foreground")
                .children(
                  "Add your own terms for image rights, personal data, and competition rules. Write in English, Swedish, or both — every event under this organization will show them automatically.",
                ),
            ),
          canWrite
            ? h.div.class("flex flex-wrap items-center gap-2").children(
                UiButton(h, {
                  variant: "solid",
                  class: "h-9 px-3.5 text-sm",
                  onClick: OrgTermsMessage.RequestedTemplate(),
                  children: [IconSparkles(h, { size: 15 }), "Start from template"],
                }),
                UiButton(h, {
                  variant: "outline",
                  class: "h-9 px-3 text-sm",
                  onClick: OrgTermsMessage.StartedWriting(),
                  children: [IconPencil(h, { size: 15 }), "Write from scratch"],
                }),
                h.label
                  .class(
                    "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground shadow-2xs transition-colors hover:bg-muted",
                  )
                  .children(
                    IconUpload(h, { size: 15 }),
                    "Import .md / .txt",
                    h.input
                      .attrs({ type: "file", accept: TERMS_IMPORT_ACCEPT, hidden: "" })
                      .value("")
                      .on("change", ({ files }) => {
                        const picked = files[0];

                        return picked ? OrgTermsMessage.PickedImportFile({ file: picked }) : undefined;
                      }),
                  ),
              )
            : null,
          FormError(h, model.error),
        )
      : h.div.class("flex flex-col gap-3").children(
          h.div.class("flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xs").children(
            h.div
              .class("flex flex-wrap items-center justify-between gap-2.5 border-b border-border bg-muted/25 px-3 py-2")
              .children(
                UiSegmentedControl(h, {
                  key: "org-terms-language",
                  value: model.language,
                  "aria-label": "Terms language",
                  options: [
                    {
                      value: "en",
                      label: h.span
                        .class("inline-flex items-center gap-1.5")
                        .children(
                          "English",
                          hasEn ? h.span.attr("aria-hidden", "true").class("size-1.5 rounded-full bg-leaf") : null,
                        ),
                    },
                    {
                      value: "sv",
                      label: h.span
                        .class("inline-flex items-center gap-1.5")
                        .children(
                          "Swedish",
                          hasSv ? h.span.attr("aria-hidden", "true").class("size-1.5 rounded-full bg-leaf") : null,
                        ),
                    },
                  ],
                  onChange: (language) => OrgTermsMessage.SwitchedLanguage({ language }),
                }),
                UiSegmentedControl(h, {
                  key: "org-terms-mode",
                  value: model.mode,
                  "aria-label": "Editor mode",
                  options: [
                    { value: "write", label: "Write" },
                    { value: "preview", label: "Preview" },
                  ],
                  onChange: (mode) => OrgTermsMessage.SwitchedMode({ mode }),
                }),
              ),
            model.mode === "write" && canWrite
              ? h.div
                  .class(
                    "flex flex-wrap items-center justify-between gap-2 border-b border-border/75 bg-card px-2.5 py-1.5",
                  )
                  .children(
                    h.div.class("flex flex-wrap items-center gap-0.5").children(
                      h.button
                        .attr("type", "button")
                        .class(toolbarBtnClass)
                        .disabled(saving)
                        .on("click", OrgTermsMessage.InsertedSnippet({ kind: "heading" }))
                        .children("Heading"),
                      h.button
                        .attr("type", "button")
                        .class(toolbarBtnClass)
                        .disabled(saving)
                        .on("click", OrgTermsMessage.InsertedSnippet({ kind: "bold" }))
                        .children("Bold"),
                      h.button
                        .attr("type", "button")
                        .class(toolbarBtnClass)
                        .disabled(saving)
                        .on("click", OrgTermsMessage.InsertedSnippet({ kind: "italic" }))
                        .children("Italic"),
                      h.button
                        .attr("type", "button")
                        .class(toolbarBtnClass)
                        .disabled(saving)
                        .on("click", OrgTermsMessage.InsertedSnippet({ kind: "list" }))
                        .children("List"),
                      h.button
                        .attr("type", "button")
                        .class(toolbarBtnClass)
                        .disabled(saving)
                        .on("click", OrgTermsMessage.InsertedSnippet({ kind: "link" }))
                        .children("Link"),
                    ),
                    h.div.class("flex items-center gap-1").children(
                      h.button
                        .attr("type", "button")
                        .class(toolbarBtnClass)
                        .disabled(saving)
                        .on("click", OrgTermsMessage.RequestedTemplate())
                        .children(IconSparkles(h, { size: 13, class: "me-1" }), "Template"),
                      h.label.class(toolbarBtnClass).children(
                        IconUpload(h, { size: 13, class: "me-1" }),
                        "Import",
                        h.input
                          .attrs({ type: "file", accept: TERMS_IMPORT_ACCEPT, hidden: "" })
                          .value("")
                          .on("change", ({ files }) => {
                            const picked = files[0];

                            return picked ? OrgTermsMessage.PickedImportFile({ file: picked }) : undefined;
                          }),
                      ),
                    ),
                  )
              : null,
            model.mode === "write"
              ? UiTextarea(h, {
                  id: "organization-terms-markdown",
                  "aria-label": model.language === "en" ? "Event terms in English" : "Event terms in Swedish",
                  value: currentText,
                  disabled: !canWrite,
                  maxLength: 50_000,
                  rows: 14,
                  placeholder:
                    model.language === "en"
                      ? "# Competition terms and conditions\n\nWrite or paste your English terms in Markdown…"
                      : "# Tävlingsvillkor och regler\n\nSkriv eller klistra in dina svenska villkor i Markdown…",
                  class:
                    "min-h-80 w-full resize-y rounded-none border-0 bg-background px-4 py-3.5 font-mono text-[13px] leading-relaxed shadow-none focus-visible:ring-0",
                  onInput: (value) => OrgTermsMessage.EditedContent({ value }),
                })
              : h.div
                  .class("min-h-80 max-h-[28rem] overflow-y-auto bg-background px-5 py-4")
                  .children(
                    currentText.trim().length > 0
                      ? MarkdownContent(h, { markdown: currentText, variant: "compact" })
                      : h.p
                          .class("text-sm text-muted-foreground")
                          .children(
                            model.language === "en"
                              ? hasSv
                                ? "No English version written. English visitors will see your Swedish terms."
                                : "Nothing to preview yet."
                              : hasEn
                                ? "No Swedish version written. Swedish visitors will see your English terms."
                                : "Nothing to preview yet.",
                          ),
                  ),
            hasLiveEvent && isDirty && canWrite
              ? h.div
                  .class(
                    "flex items-start gap-2.5 border-t border-golden-hour/25 bg-golden-hour/8 px-4 py-2.5 text-xs leading-relaxed text-golden-hour-ink",
                  )
                  .children(
                    IconAlertTriangle(h, { size: 15, class: "mt-0.5 shrink-0" }),
                    h.span(
                      `You have an active or upcoming event. Saving creates version ${nextVersion} for new registrations. Already registered participants stay recorded under the version they accepted.`,
                    ),
                  )
              : null,
            h.div
              .class("flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/25 px-4 py-3")
              .children(
                h.div.class("flex items-center gap-3 text-xs text-muted-foreground").children(
                  saving
                    ? h.span("Saving…")
                    : isDirty
                      ? h.span
                          .class("inline-flex items-center gap-1.5 text-foreground")
                          .children(
                            h.span.attr("aria-hidden", "true").class("size-1.5 rounded-full bg-golden-hour"),
                            "Unsaved changes",
                          )
                      : model.savedFlash && active
                        ? h.span
                            .attr("role", "status")
                            .class("inline-flex items-center gap-1.5 text-foreground")
                            .children(
                              h.span.attr("aria-hidden", "true").class("size-1.5 rounded-full bg-leaf"),
                              `Saved as v${active.version}`,
                            )
                        : active
                          ? h.span(`Version ${active.version} saved`)
                          : h.span("Add text in English, Swedish, or both"),
                  active && canWrite
                    ? h.button
                        .attr("type", "button")
                        .disabled(saving || clearing)
                        .on("click", OrgTermsMessage.SetClearOpen({ open: true }))
                        .class(
                          "inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-destructive disabled:opacity-40",
                        )
                        .children(IconTrash(h, { size: 13 }), "Clear")
                    : null,
                ),
                canWrite
                  ? h.div.class("flex items-center gap-2").children(
                      isDirty
                        ? UiButton(h, {
                            variant: "ghost",
                            class: "h-8 px-2.5 text-xs",
                            disabled: saving,
                            onClick: OrgTermsMessage.DiscardedDraft(),
                            children: "Discard",
                          })
                        : null,
                      UiButton(h, {
                        variant: "solid",
                        class: "h-8 px-3.5 text-xs",
                        disabled: !isDirty || isEmpty || saving,
                        pending: saving,
                        onClick: OrgTermsMessage.SubmittedSave(),
                        children: versions.length > 0 ? `Save as v${nextVersion}` : "Save terms",
                      }),
                    )
                  : null,
              ),
          ),
          FormError(h, model.error),
          h.p
            .class("text-xs leading-relaxed text-muted-foreground")
            .children(
              "Supports Markdown (headings, lists, bold, italic, links). If you only write one language, all participants see that version. Every save creates an immutable version for audit history.",
            ),
        );

    return h.div.style({ display: "contents" }).children(
      h.section
        .attr("aria-labelledby", headingId)
        .class(
          "grid grid-cols-1 items-start gap-x-10 gap-y-5 border-t border-border pt-8 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]",
        )
        .children(
          h.div
            .class("flex min-w-0 flex-col gap-1.5")
            .children(
              h.h2
                .attr("id", headingId)
                .class("text-[15px] leading-6 font-semibold tracking-[-0.01em]")
                .children("Event terms"),
              h.p
                .class("text-sm leading-relaxed text-muted-foreground")
                .children(
                  `Shown to participants registering for ${organizationName}'s events alongside Blikka's terms and privacy policy.`,
                ),
              aside,
            ),
          h.div.class("flex min-w-0 flex-col").children(workspace),
        ),
      ConfirmDialogView(h, {
        key: `org-terms-template-${h.props.organizationId}`,
        open: model.templateConfirmOpen,
        title: "Replace draft with starter template?",
        description:
          "Loading the starter template replaces both English and Swedish text in the editor. Your saved version stays unchanged until you save.",
        action: "Replace draft",
        variant: "solid",
        onOpenChange: (open) => (open ? OrgTermsMessage.RequestedTemplate() : OrgTermsMessage.CanceledTemplate()),
        onConfirm: OrgTermsMessage.ConfirmedTemplate(),
      }),
      ConfirmDialogView(h, {
        key: `org-terms-import-${h.props.organizationId}`,
        open: model.pendingImport !== null,
        title: `Replace ${model.language === "en" ? "English" : "Swedish"} draft?`,
        description: "Importing this file replaces the text currently in this language tab until you save or discard.",
        action: "Replace text",
        variant: "solid",
        onOpenChange: () => OrgTermsMessage.CanceledImport(),
        onConfirm: OrgTermsMessage.ConfirmedImport(),
      }),
      ConfirmDialogView(h, {
        key: `org-terms-clear-${h.props.organizationId}`,
        open: model.clearOpen,
        title: "Clear active event terms?",
        description:
          "New participants will only accept Blikka's terms and privacy policy. Previous versions stay archived in version history for participants who already accepted them.",
        action: "Clear active terms",
        pending: clearing,
        error: model.clearError,
        onOpenChange: (open) => OrgTermsMessage.SetClearOpen({ open }),
        onConfirm: OrgTermsMessage.ConfirmedClear(),
      }),
      SideSheetView(h, {
        key: `org-terms-history-${h.props.organizationId}`,
        open: model.historyOpen,
        title: "Terms version history",
        description: "Every saved revision is immutable so participant acceptances remain verifiable.",
        class: "w-[min(34rem,calc(100vw-1.5rem))]",
        onOpenChange: (open) => OrgTermsMessage.SetHistoryOpen({ open }),
        footer:
          selectedHistory && canWrite
            ? [
                h.span(`Viewing v${selectedHistory.version}`),
                UiButton(h, {
                  variant: "outline",
                  class: "h-8 px-3 text-xs",
                  onClick: OrgTermsMessage.RestoredHistoryVersion({ versionId: selectedHistory.id }),
                  children: [IconArrowBackUp(h, { size: 14 }), "Load into editor"],
                }),
              ]
            : undefined,
        children:
          versions.length === 0
            ? h.p.class("p-3 text-sm text-muted-foreground").children("No saved versions yet.")
            : [
                h.div.class("flex flex-col gap-1.5 px-2 pb-3").children(
                  ...versions.map((entry) => {
                    const isActive = active?.id === entry.id;
                    const isSelected = selectedHistory?.id === entry.id;

                    return h.button
                      .key(entry.id)
                      .attr("type", "button")
                      .on("click", OrgTermsMessage.SelectedHistoryVersion({ versionId: entry.id }))
                      .class(
                        `flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                          isSelected
                            ? "bg-muted text-foreground ring-1 ring-border"
                            : "text-foreground/85 hover:bg-muted/50"
                        }`,
                      )
                      .children(
                        h.div
                          .class("flex min-w-0 flex-col gap-0.5")
                          .children(
                            h.div
                              .class("flex items-center gap-2")
                              .children(
                                h.span.class("font-mono text-xs font-semibold").children(`v${entry.version}`),
                                isActive
                                  ? h.span
                                      .class(
                                        "rounded-full bg-leaf/15 px-2 py-0.5 text-[11px] font-medium text-leaf-ink",
                                      )
                                      .children("Active")
                                  : null,
                                h.span
                                  .class("text-xs text-muted-foreground")
                                  .children(formatDateShort(entry.created_at)),
                              ),
                            h.span
                              .class("truncate text-xs text-muted-foreground")
                              .children(
                                [
                                  entry.created_by_name ? `by ${entry.created_by_name}` : null,
                                  plural(entry.accepted_count, "acceptance"),
                                ]
                                  .filter(Boolean)
                                  .join(" · "),
                              ),
                          ),
                      );
                  }),
                ),
                selectedHistory && resolvedHistory
                  ? h.div.class("mt-1 flex flex-col gap-3 border-t border-border px-2.5 pt-4").children(
                      resolvedHistory.hasBoth
                        ? h.div.class("flex justify-end").children(
                            UiSegmentedControl(h, {
                              key: "org-terms-history-lang",
                              value: resolvedHistory.language,
                              options: [
                                { value: "en", label: "English" },
                                { value: "sv", label: "Swedish" },
                              ],
                              onChange: (language: TermsLanguage) =>
                                OrgTermsMessage.SwitchedHistoryLanguage({ language }),
                            }),
                          )
                        : null,
                      MarkdownContent(h, { markdown: resolvedHistory.content, variant: "compact" }),
                    )
                  : null,
              ],
      }),
    );
  },
});
