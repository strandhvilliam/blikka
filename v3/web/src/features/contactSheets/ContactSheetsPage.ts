import "@/styles/contact-sheets.css";
import {
  computeContactSheetLayout,
  ContactSheetCellAspect,
  ContactSheetConfig,
  ContactSheetCropAnchor,
  ContactSheetFitMode,
  ContactSheetFontFamily,
  ContactSheetHorizontalAlign,
  ContactSheetPaperColor,
  ContactSheetPreset,
  ContactSheetSponsorCellPosition,
  ContactSheetSponsorPlacement,
  ContactSheetVerticalAlign,
  DEFAULT_CONTACT_SHEET_CONFIG,
  presetMetaOf,
  resolveContactSheetConfig,
} from "@blikka/photos/contactSheet";
import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import { CompetitionQuery, UpdateCompetition } from "@/api/competitions.ts";
import {
  CompetitionContactSheetsQuery,
  GenerateCompetitionContactSheets,
  GenerateParticipantContactSheet,
  GetContactSheetDownload,
  ParticipantContactSheetPreviewQuery,
} from "@/api/contactSheets.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { type ParticipantSearch, ParticipantsQuery } from "@/api/participants.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { toastError, toastSuccess } from "@/components/ui/toast.ts";
import { triggerFileDownload } from "@/lib/download.ts";
import { plural } from "@/lib/format.ts";
import { fullName } from "@/lib/names.ts";
import { formatReference } from "@/lib/reference.ts";
import { AppRoute } from "@/routes/routes.ts";
import { ContactSheetCanvas, type PreviewSourceOption, SAMPLE_PREVIEW_VALUE } from "./ContactSheetCanvas.ts";
import { ContactSheetInspector } from "./ContactSheetInspector.ts";
import {
  applyPreset,
  clampInt,
  clampPageIndex,
  isConfigDirty,
  parseDimensionInput,
  setOrientation,
  stepColumns,
  stepMaxPhotos,
} from "./ContactSheetsPage.logic.ts";
import { buildSampleFrames, type PreviewFrame } from "./samplePhotos.ts";

const PREVIEW_PARTICIPANTS_SEARCH: ParticipantSearch = { sorting: "-topics" };

const RefreshSummary = Command.make(
  "contactSheets/RefreshStudioSummary",
  {
    args: {
      competitionId: Schema.String,
    },
  },
  ({ competitionId }) => CompetitionContactSheetsQuery.invalidate({ competitionId }).pipe(Effect.as(Component.noop)),
);

const StartDownload = Command.make(
  "contactSheets/StartStudioDownload",
  {
    args: {
      url: Schema.String,
      filename: Schema.String,
    },
  },
  ({ url, filename }) =>
    Effect.sync(() => {
      triggerFileDownload(url, filename);
    }).pipe(Effect.as(Component.noop)),
);

const RetryStudioPage = Command.make(
  "contactSheets/RetryStudioPage",
  {
    args: {
      organizationId: Schema.String,
      competitionId: Schema.String,
    },
  },
  ({ organizationId, competitionId }) =>
    Effect.all(
      [
        OrganizationQuery.invalidate({ id: organizationId }),
        CompetitionQuery.invalidate({ id: competitionId }),
        TopicsQuery.invalidate({ competitionId }),
        ParticipantsQuery.invalidate({ competitionId, search: PREVIEW_PARTICIPANTS_SEARCH }),
        CompetitionContactSheetsQuery.invalidate({ competitionId }),
      ],
      { discard: true, concurrency: 8 },
    ).pipe(Effect.as(Component.noop)),
);

const AfterSaveActionSchema = Schema.Literals(["none", "generate_all", "generate_participant"]);

const clampFontWeight = (value: number): number => clampInt(Math.round(value / 100) * 100, 100, 800);

const clampHalfStep = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, Math.round(value * 2) / 2));

const ContactSheetsPageMessage = UiSchema.TaggedEnum({
  SelectPreviewSource: { value: Schema.String },
  ChangePage: { pageIndex: Schema.Number },
  SetColumns: { columns: Schema.NullOr(Schema.Number), base: ContactSheetConfig },
  StepColumns: { delta: Schema.Literals([-1, 1]), currentCols: Schema.Number, base: ContactSheetConfig },
  SetMaxPhotos: { maxPhotos: Schema.NullOr(Schema.Number), base: ContactSheetConfig },
  StepMaxPhotos: { delta: Schema.Literals([-1, 1]), frameCount: Schema.Number, base: ContactSheetConfig },
  SelectPreset: { preset: ContactSheetPreset, base: ContactSheetConfig },
  SetOrientation: { landscape: Schema.Boolean, base: ContactSheetConfig },
  ChangeCustomWidth: { raw: Schema.String, base: ContactSheetConfig },
  ChangeCustomHeight: { raw: Schema.String, base: ContactSheetConfig },
  SelectPaper: { paper: ContactSheetPaperColor, base: ContactSheetConfig },
  ChangeMargin: { value: Schema.Number, base: ContactSheetConfig },
  ChangeGap: { value: Schema.Number, base: ContactSheetConfig },
  ChangeCornerRadius: { value: Schema.Number, base: ContactSheetConfig },
  ChangeFitMode: { mode: ContactSheetFitMode, base: ContactSheetConfig },
  ChangeCellAspect: { aspect: ContactSheetCellAspect, base: ContactSheetConfig },
  ChangeCropAnchor: { anchor: ContactSheetCropAnchor, base: ContactSheetConfig },
  ChangeFitAlign: {
    x: ContactSheetHorizontalAlign,
    y: ContactSheetVerticalAlign,
    base: ContactSheetConfig,
  },
  ChangeLabelFontFamily: { family: ContactSheetFontFamily, base: ContactSheetConfig },
  ChangeLabelFontSize: { size: Schema.Number, base: ContactSheetConfig },
  ChangeLabelFontWeight: { weight: Schema.Number, base: ContactSheetConfig },
  ChangeReferenceFontFamily: { family: ContactSheetFontFamily, base: ContactSheetConfig },
  ChangeReferenceFontSize: { size: Schema.Number, base: ContactSheetConfig },
  ChangeReferenceFontWeight: { weight: Schema.Number, base: ContactSheetConfig },
  ToggleLabels: { checked: Schema.Boolean, base: ContactSheetConfig },
  ToggleReference: { checked: Schema.Boolean, base: ContactSheetConfig },
  ChangeSponsorPlacement: { placement: ContactSheetSponsorPlacement, base: ContactSheetConfig },
  ChangeSponsorCellPosition: { position: ContactSheetSponsorCellPosition, base: ContactSheetConfig },
  ResetDraft: {},
  ApplyDefaults: {},
  SaveStyle: { config: ContactSheetConfig, after: AfterSaveActionSchema },
  SavedStyle: { after: AfterSaveActionSchema },
  FailedSaveStyle: {},
  TriggerGenerateCompetition: { onlyFailed: Schema.Boolean, onlyStale: Schema.Boolean },
  QueuedCompetition: { queued: Schema.Number },
  FailedGenerateCompetition: {},
  TriggerGenerateParticipant: { participantId: Schema.String },
  QueuedParticipant: {},
  FailedGenerateParticipant: {},
  ClickDownload: { sheetId: Schema.String },
  ReadyDownload: { url: Schema.String, filename: Schema.String },
  FailedDownload: {},
  TickPoll: {},
  ResetPage: {},
  Retry: {},
});

const ContactSheetsPageModelSchema = Schema.Struct({
  draftConfig: Schema.NullOr(ContactSheetConfig),
  previewParticipantId: Schema.NullOr(Schema.String),
  pageIndex: Schema.Number,
});

const initialModel = {
  draftConfig: null,
  previewParticipantId: null,
  pageIndex: 0,
};

export const ContactSheetsPage = Html.component({
  name: "ContactSheetsPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    orgSlug: Schema.String,
    competitionId: Schema.String,
    eventSlug: Schema.String,
  }),
  model: ContactSheetsPageModelSchema,
  message: ContactSheetsPageMessage,
  queries: {
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
    competition: {
      query: CompetitionQuery,
      args: ({ props }) => ({ id: props.competitionId }),
    },
    topics: {
      query: TopicsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    participants: {
      query: ParticipantsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId, search: PREVIEW_PARTICIPANTS_SEARCH }),
    },
    summary: {
      query: CompetitionContactSheetsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    participantPreview: {
      query: ParticipantContactSheetPreviewQuery,
      args: ({ props, model }) =>
        model.previewParticipantId !== null
          ? { competitionId: props.competitionId, participantId: model.previewParticipantId }
          : undefined,
    },
  },
}).make({
  init: () => ({ ...initialModel }),
  onPropsChange: (next, previous) =>
    next.competitionId !== previous.competitionId ? ContactSheetsPageMessage.ResetPage() : undefined,
  update: {
    SelectPreviewSource: ($, { value }) =>
      $.evolve({
        previewParticipantId: value === SAMPLE_PREVIEW_VALUE ? null : value,
        pageIndex: 0,
      }),
    ChangePage: ($, { pageIndex }) => $.evolve({ pageIndex: Math.max(0, pageIndex) }),
    SetColumns: ($, { columns, base }) =>
      $.evolve({
        draftConfig: { ...base, columns: columns === null ? null : clampInt(columns, 1, 8) },
        pageIndex: 0,
      }),
    StepColumns: ($, { delta, currentCols, base }) =>
      $.evolve({
        draftConfig: stepColumns(base, currentCols, delta),
        pageIndex: 0,
      }),
    SetMaxPhotos: ($, { maxPhotos, base }) =>
      $.evolve({
        draftConfig: { ...base, max_photos: maxPhotos === null ? null : clampInt(maxPhotos, 1, 64) },
        pageIndex: 0,
      }),
    StepMaxPhotos: ($, { delta, frameCount, base }) =>
      $.evolve({
        draftConfig: stepMaxPhotos(base, frameCount, delta),
        pageIndex: 0,
      }),
    SelectPreset: ($, { preset, base }) => $.evolve({ draftConfig: applyPreset(base, preset) }),
    SetOrientation: ($, { landscape, base }) => $.evolve({ draftConfig: setOrientation(base, landscape) }),
    ChangeCustomWidth: ($, { raw, base }) =>
      $.evolve({
        draftConfig: { ...base, custom_width: parseDimensionInput(raw, base.custom_width) },
      }),
    ChangeCustomHeight: ($, { raw, base }) =>
      $.evolve({
        draftConfig: { ...base, custom_height: parseDimensionInput(raw, base.custom_height) },
      }),
    SelectPaper: ($, { paper, base }) => $.evolve({ draftConfig: { ...base, paper } }),
    ChangeMargin: ($, { value, base }) => $.evolve({ draftConfig: { ...base, margin: clampInt(value, 0, 300) } }),
    ChangeGap: ($, { value, base }) => $.evolve({ draftConfig: { ...base, gap: clampInt(value, 0, 160) } }),
    ChangeCornerRadius: ($, { value, base }) =>
      $.evolve({ draftConfig: { ...base, corner_radius: clampInt(value, 0, 64) } }),
    ChangeFitMode: ($, { mode, base }) => $.evolve({ draftConfig: { ...base, fit_mode: mode } }),
    ChangeCellAspect: ($, { aspect, base }) => $.evolve({ draftConfig: { ...base, cell_aspect: aspect } }),
    ChangeCropAnchor: ($, { anchor, base }) => $.evolve({ draftConfig: { ...base, crop_anchor: anchor } }),
    ChangeFitAlign: ($, { x, y, base }) => $.evolve({ draftConfig: { ...base, fit_align_x: x, fit_align_y: y } }),
    ChangeLabelFontFamily: ($, { family, base }) => $.evolve({ draftConfig: { ...base, label_font_family: family } }),
    ChangeLabelFontSize: ($, { size, base }) =>
      $.evolve({ draftConfig: { ...base, label_font_size: clampHalfStep(size, 4, 18) } }),
    ChangeLabelFontWeight: ($, { weight, base }) =>
      $.evolve({ draftConfig: { ...base, label_font_weight: clampFontWeight(weight) } }),
    ChangeReferenceFontFamily: ($, { family, base }) =>
      $.evolve({ draftConfig: { ...base, reference_font_family: family } }),
    ChangeReferenceFontSize: ($, { size, base }) =>
      $.evolve({ draftConfig: { ...base, reference_font_size: clampInt(size, 12, 64) } }),
    ChangeReferenceFontWeight: ($, { weight, base }) =>
      $.evolve({ draftConfig: { ...base, reference_font_weight: clampFontWeight(weight) } }),
    ToggleLabels: ($, { checked, base }) => $.evolve({ draftConfig: { ...base, show_labels: checked } }),
    ToggleReference: ($, { checked, base }) => $.evolve({ draftConfig: { ...base, show_reference: checked } }),
    ChangeSponsorPlacement: ($, { placement, base }) =>
      $.evolve({ draftConfig: { ...base, sponsor_placement: placement }, pageIndex: 0 }),
    ChangeSponsorCellPosition: ($, { position, base }) =>
      $.evolve({ draftConfig: { ...base, sponsor_cell_position: position } }),
    ResetDraft: ($) => $.evolve({ draftConfig: null }),
    ApplyDefaults: ($) => $.evolve({ draftConfig: { ...DEFAULT_CONTACT_SHEET_CONFIG }, pageIndex: 0 }),
    SaveStyle: ($, { config, after }) =>
      $.run(
        UpdateCompetition.make({
          id: $.props.competitionId,
          body: { contact_sheet_config: config },
        }).pipe(
          Command.match({
            onSuccess: () => ContactSheetsPageMessage.SavedStyle({ after }),
            onFailure: () => ContactSheetsPageMessage.FailedSaveStyle(),
          }),
        ),
      ),
    SavedStyle: ($, { after }) => {
      if (after === "generate_all") {
        return $.evolve({ draftConfig: null }).run(
          GenerateCompetitionContactSheets.make({
            competitionId: $.props.competitionId,
          }).pipe(
            Command.match({
              onSuccess: ({ queued }) => ContactSheetsPageMessage.QueuedCompetition({ queued }),
              onFailure: () => ContactSheetsPageMessage.FailedGenerateCompetition(),
            }),
          ),
        );
      }

      if (after === "generate_participant" && $.model.previewParticipantId !== null) {
        return $.evolve({ draftConfig: null }).run(
          GenerateParticipantContactSheet.make({
            participantId: $.model.previewParticipantId,
          }).pipe(
            Command.match({
              onSuccess: () => ContactSheetsPageMessage.QueuedParticipant(),
              onFailure: () => ContactSheetsPageMessage.FailedGenerateParticipant(),
            }),
          ),
        );
      }

      return $.evolve({ draftConfig: null }).run(toastSuccess("Contact sheet style saved"));
    },
    FailedSaveStyle: ($) => $.run(toastError("Couldn't save the contact sheet style. Try again.")),
    TriggerGenerateCompetition: ($, { onlyFailed, onlyStale }) =>
      $.run(
        GenerateCompetitionContactSheets.make({
          competitionId: $.props.competitionId,
          onlyFailed,
          onlyStale,
        }).pipe(
          Command.match({
            onSuccess: ({ queued }) => ContactSheetsPageMessage.QueuedCompetition({ queued }),
            onFailure: () => ContactSheetsPageMessage.FailedGenerateCompetition(),
          }),
        ),
      ),
    QueuedCompetition: ($, { queued }) =>
      $.run(
        toastSuccess(
          queued > 0 ? `Queued ${plural(queued, "contact sheet")} for rendering` : "No contact sheets needed updating",
        ),
      ),
    FailedGenerateCompetition: ($) => $.run(toastError("Couldn't start contact sheet generation. Try again.")),
    TriggerGenerateParticipant: ($, { participantId }) =>
      $.run(
        GenerateParticipantContactSheet.make({ participantId }).pipe(
          Command.match({
            onSuccess: () => ContactSheetsPageMessage.QueuedParticipant(),
            onFailure: () => ContactSheetsPageMessage.FailedGenerateParticipant(),
          }),
        ),
      ),
    QueuedParticipant: ($) => $.run(toastSuccess("Contact sheet queued for rendering")),
    FailedGenerateParticipant: ($) => $.run(toastError("Couldn't render that contact sheet. Try again.")),
    ClickDownload: ($, { sheetId }) =>
      $.run(
        GetContactSheetDownload.make({ id: sheetId }).pipe(
          Command.match({
            onSuccess: ({ url, filename }) => ContactSheetsPageMessage.ReadyDownload({ url, filename }),
            onFailure: () => ContactSheetsPageMessage.FailedDownload(),
          }),
        ),
      ),
    ReadyDownload: ($, { url, filename }) => $.run(StartDownload.make({ url, filename })),
    FailedDownload: ($) => $.run(toastError("Couldn't prepare the contact sheet download. Try again.")),
    TickPoll: ($) => $.run(RefreshSummary.make({ competitionId: $.props.competitionId })),
    ResetPage: ($) => $.set({ ...initialModel }),
    Retry: ($) =>
      $.run(
        RetryStudioPage.make({
          organizationId: $.props.organizationId,
          competitionId: $.props.competitionId,
        }),
      ),
  },
  subscriptions: ({ props, queries }) => {
    const sheetsInFlight =
      AsyncResult.isSuccess(queries.summary) && queries.summary.value.pending + queries.summary.value.rendering > 0;

    return [
      sheetsInFlight &&
        Subscription.make("contact-sheets-studio-poll", props.competitionId, () =>
          Stream.tick("2 seconds").pipe(Stream.drop(1), Stream.as(ContactSheetsPageMessage.TickPoll())),
        ),
    ];
  },
  view: (h, model) => {
    const { organization, competition, topics, participants, summary, participantPreview } = h.queries;

    if (
      AsyncResult.isFailure(organization) ||
      AsyncResult.isFailure(competition) ||
      AsyncResult.isFailure(topics) ||
      AsyncResult.isFailure(participants)
    ) {
      return h.div
        .class(
          "flex min-h-0 flex-1 flex-col bg-sheet lg:overflow-hidden lg:rounded-2xl lg:shadow-(--dashboard-sheet-shadow) lg:[corner-shape:squircle]",
        )
        .children(RouteError(h, ContactSheetsPageMessage.Retry()));
    }

    if (
      !AsyncResult.isSuccess(organization) ||
      !AsyncResult.isSuccess(competition) ||
      !AsyncResult.isSuccess(topics) ||
      !AsyncResult.isSuccess(participants)
    ) {
      return h.div
        .class(
          "flex min-h-0 flex-1 flex-col bg-sheet lg:overflow-hidden lg:rounded-2xl lg:shadow-(--dashboard-sheet-shadow) lg:[corner-shape:squircle]",
        )
        .children(RoutePending(h));
    }

    const org = organization.value;
    const event = competition.value;
    const topicItems = topics.value;
    const participantItems = participants.value.items;
    const summaryData = AsyncResult.isSuccess(summary) ? summary.value : null;

    const canWrite = org.permissions.includes("competitions:write") && org.permissions.includes("submissions:write");

    const savedConfig = resolveContactSheetConfig(summaryData?.config ?? event.contact_sheet_config);
    const activeConfig = model.draftConfig ?? savedConfig;
    const dirty = isConfigDirty(activeConfig, savedConfig);

    const eligibleParticipants = participantItems.filter((person) => person.topics.some((status) => status === "done"));

    const previewOptions: ReadonlyArray<PreviewSourceOption> = [
      { value: SAMPLE_PREVIEW_VALUE, label: "Sample photos", meta: `${topicItems.length || 12} frames` },
      ...eligibleParticipants.map((person) => {
        const doneCount = person.topics.filter((status) => status === "done").length;
        const ref = formatReference(event, person.reference);
        const name = fullName(person) || person.email;

        return {
          value: person.id,
          label: `${ref} · ${name}`,
          meta: `${doneCount} ${doneCount === 1 ? "photo" : "photos"}`,
        };
      }),
    ];

    const selectedParticipant =
      model.previewParticipantId !== null
        ? (eligibleParticipants.find((person) => person.id === model.previewParticipantId) ?? null)
        : null;

    const previewData =
      selectedParticipant !== null && AsyncResult.isSuccess(participantPreview) ? participantPreview.value : null;

    const previewLoading = selectedParticipant !== null && AsyncResult.isInitial(participantPreview);

    const frames: ReadonlyArray<PreviewFrame> =
      previewData !== null
        ? previewData.frames.map((frame) => ({
            position: frame.position,
            topicName: frame.topic_name,
            photoUrl: frame.photo_url,
          }))
        : buildSampleFrames(topicItems);

    const reference =
      previewData !== null
        ? previewData.reference
        : selectedParticipant !== null
          ? formatReference(event, selectedParticipant.reference)
          : formatReference(event, 42);

    const contactSponsors = summaryData?.sponsors ?? [];

    const layout = computeContactSheetLayout(activeConfig, frames, reference, {
      sponsorCount: contactSponsors.length,
    });

    const pageIndex = clampPageIndex(model.pageIndex, layout.pages.length);

    const sponsorsHref = AppRoute.EventSponsors.href({
      params: { orgSlug: h.props.orgSlug, eventSlug: h.props.eventSlug },
    });

    const selectedParticipantSheet =
      selectedParticipant !== null && summaryData !== null
        ? (summaryData.items.find((sheet) => sheet.participant_id === selectedParticipant.id) ?? null)
        : null;

    const selectedParticipantHref =
      selectedParticipant !== null
        ? AppRoute.EventParticipant.href({
            params: {
              orgSlug: h.props.orgSlug,
              eventSlug: h.props.eventSlug,
              participantId: selectedParticipant.id,
            },
          })
        : null;

    const currentSavedHash = summaryData?.config_hash ?? "";
    const presetMeta = presetMetaOf(activeConfig.preset);

    return h.div.class("grid min-h-0 flex-1 lg:h-full lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:gap-2.5").children(
      ContactSheetCanvas(h, {
        config: activeConfig,
        layout,
        presetLabel: presetMeta.label,
        frames,
        sponsors: contactSponsors,
        reference,
        pageIndex,
        previewSourceValue: selectedParticipant?.id ?? SAMPLE_PREVIEW_VALUE,
        previewOptions,
        previewLoading,
        selectedParticipantHref,
        selectedParticipantSheet,
        currentSavedHash,
        canWrite,
        generatingParticipant: h.isRunning(GenerateParticipantContactSheet),
        downloadingSheet: h.isRunning(GetContactSheetDownload),
        onSelectPreviewSource: (value) => ContactSheetsPageMessage.SelectPreviewSource({ value }),
        onChangePage: (nextPage) => ContactSheetsPageMessage.ChangePage({ pageIndex: nextPage }),
        onGenerateParticipant:
          selectedParticipant !== null
            ? dirty
              ? ContactSheetsPageMessage.SaveStyle({ config: activeConfig, after: "generate_participant" })
              : ContactSheetsPageMessage.TriggerGenerateParticipant({ participantId: selectedParticipant.id })
            : ContactSheetsPageMessage.ResetDraft(),
        onDownloadSheet: (sheetId) => ContactSheetsPageMessage.ClickDownload({ sheetId }),
      }),
      ContactSheetInspector(h, {
        config: activeConfig,
        layout,
        frameCount: frames.length,
        sponsorCount: contactSponsors.length,
        sponsorsHref,
        dirty,
        canWrite,
        saving: h.isRunning(UpdateCompetition),
        generating: h.isRunning(GenerateCompetitionContactSheets),
        summary: summaryData,
        onSetColumns: (columns) => ContactSheetsPageMessage.SetColumns({ columns, base: activeConfig }),
        onStepColumns: (delta) =>
          ContactSheetsPageMessage.StepColumns({ delta, currentCols: layout.cols, base: activeConfig }),
        onSetMaxPhotos: (maxPhotos) => ContactSheetsPageMessage.SetMaxPhotos({ maxPhotos, base: activeConfig }),
        onStepMaxPhotos: (delta) =>
          ContactSheetsPageMessage.StepMaxPhotos({ delta, frameCount: frames.length, base: activeConfig }),
        onSelectPreset: (preset) => ContactSheetsPageMessage.SelectPreset({ preset, base: activeConfig }),
        onSetOrientation: (landscape) => ContactSheetsPageMessage.SetOrientation({ landscape, base: activeConfig }),
        onChangeCustomWidth: (raw) => ContactSheetsPageMessage.ChangeCustomWidth({ raw, base: activeConfig }),
        onChangeCustomHeight: (raw) => ContactSheetsPageMessage.ChangeCustomHeight({ raw, base: activeConfig }),
        onSelectPaper: (paper) => ContactSheetsPageMessage.SelectPaper({ paper, base: activeConfig }),
        onChangeMargin: (value) => ContactSheetsPageMessage.ChangeMargin({ value, base: activeConfig }),
        onChangeGap: (value) => ContactSheetsPageMessage.ChangeGap({ value, base: activeConfig }),
        onChangeCornerRadius: (value) => ContactSheetsPageMessage.ChangeCornerRadius({ value, base: activeConfig }),
        onChangeFitMode: (mode) => ContactSheetsPageMessage.ChangeFitMode({ mode, base: activeConfig }),
        onChangeCellAspect: (aspect) => ContactSheetsPageMessage.ChangeCellAspect({ aspect, base: activeConfig }),
        onChangeCropAnchor: (anchor) => ContactSheetsPageMessage.ChangeCropAnchor({ anchor, base: activeConfig }),
        onChangeFitAlign: (x, y) => ContactSheetsPageMessage.ChangeFitAlign({ x, y, base: activeConfig }),
        onChangeLabelFontFamily: (family) =>
          ContactSheetsPageMessage.ChangeLabelFontFamily({ family, base: activeConfig }),
        onChangeLabelFontSize: (size) => ContactSheetsPageMessage.ChangeLabelFontSize({ size, base: activeConfig }),
        onChangeLabelFontWeight: (weight) =>
          ContactSheetsPageMessage.ChangeLabelFontWeight({ weight, base: activeConfig }),
        onChangeReferenceFontFamily: (family) =>
          ContactSheetsPageMessage.ChangeReferenceFontFamily({ family, base: activeConfig }),
        onChangeReferenceFontSize: (size) =>
          ContactSheetsPageMessage.ChangeReferenceFontSize({ size, base: activeConfig }),
        onChangeReferenceFontWeight: (weight) =>
          ContactSheetsPageMessage.ChangeReferenceFontWeight({ weight, base: activeConfig }),
        onToggleLabels: (checked) => ContactSheetsPageMessage.ToggleLabels({ checked, base: activeConfig }),
        onToggleReference: (checked) => ContactSheetsPageMessage.ToggleReference({ checked, base: activeConfig }),
        onChangeSponsorPlacement: (placement) =>
          ContactSheetsPageMessage.ChangeSponsorPlacement({ placement, base: activeConfig }),
        onChangeSponsorCellPosition: (position) =>
          ContactSheetsPageMessage.ChangeSponsorCellPosition({ position, base: activeConfig }),
        onReset: ContactSheetsPageMessage.ResetDraft(),
        onResetDefaults: ContactSheetsPageMessage.ApplyDefaults(),
        onSave: ContactSheetsPageMessage.SaveStyle({ config: activeConfig, after: "none" }),
        onGenerateAll: dirty
          ? ContactSheetsPageMessage.SaveStyle({ config: activeConfig, after: "generate_all" })
          : ContactSheetsPageMessage.TriggerGenerateCompetition({ onlyFailed: false, onlyStale: false }),
        onUpdateStale: ContactSheetsPageMessage.TriggerGenerateCompetition({ onlyFailed: false, onlyStale: true }),
        onRetryFailed: ContactSheetsPageMessage.TriggerGenerateCompetition({ onlyFailed: true, onlyStale: false }),
      }),
    );
  },
});
