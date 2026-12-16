import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { errorText, trustedJson } from "@/api/client.ts";
import { type Competition, UpdateCompetition } from "@/api/competitions.ts";
import { SettingsForm } from "@/components/Section.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { WallClockInput } from "@/components/WallClockInput.ts";
import { NowShared } from "@/lib/now.ts";
import { formatIn, instantOf, wallClockOf, zoneName } from "@/lib/timeZone.ts";
import { windowChange, windowDot, windowState } from "@/lib/window.ts";
import { syncField } from "./syncField.ts";

const submissionsText = (competition: Competition, now: Date) => {
  const { opens_at, closes_at } = competition;
  const at = (iso: string) => formatIn(iso, competition.time_zone);
  const state = windowState(competition, now);

  if (state === "closed") {
    return `Closed ${at(closes_at!)}.`;
  }

  if (state === "not-open") {
    return opens_at ? `Opens ${at(opens_at)}.` : "Not open yet.";
  }

  return `Open since ${at(opens_at!)}${closes_at ? `, closes ${at(closes_at)}` : ", no deadline"}.`;
};

const byHand = {
  "not-open": "Open submissions now",
  open: "Close submissions now",
  closed: "Reopen submissions",
} as const;

const SubmissionsMessage = UiSchema.TaggedEnum({
  SyncedServer: {},
  UpdatedOpens: { value: Schema.String },
  UpdatedCloses: { value: Schema.String },
  ClickedByHand: {},
  Submitted: {},
  Succeeded: {},
  Failed: { message: Schema.String },
});

export const SubmissionsSection = Html.component({
  name: "SubmissionsSection",
  props: Schema.Struct({
    competition: trustedJson<Competition>(),
    canWrite: Schema.Boolean,
  }),
  model: Schema.Struct({
    syncedOpens: Schema.String,
    syncedCloses: Schema.String,
    opens: Schema.String,
    closes: Schema.String,
    saved: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
  }),
  message: SubmissionsMessage,
  reads: {
    now: NowShared,
  },
}).make({
  init: ($) => {
    const zone = $.props.competition.time_zone;
    const opens = wallClockOf($.props.competition.opens_at, zone);
    const closes = wallClockOf($.props.competition.closes_at, zone);

    return {
      syncedOpens: opens,
      syncedCloses: closes,
      opens,
      closes,
      saved: false,
      error: null,
    };
  },
  onPropsChange: (props, previous) => {
    if (
      props.competition.opens_at !== previous.competition.opens_at ||
      props.competition.closes_at !== previous.competition.closes_at ||
      props.competition.time_zone !== previous.competition.time_zone
    ) {
      return SubmissionsMessage.SyncedServer();
    }

    return undefined;
  },
  update: {
    SyncedServer: ($) => {
      const zone = $.props.competition.time_zone;

      const [opens, syncedOpens] = syncField(
        $.model.opens,
        $.model.syncedOpens,
        wallClockOf($.props.competition.opens_at, zone),
      );

      const [closes, syncedCloses] = syncField(
        $.model.closes,
        $.model.syncedCloses,
        wallClockOf($.props.competition.closes_at, zone),
      );

      return $.evolve({ opens, syncedOpens, closes, syncedCloses });
    },
    UpdatedOpens: ($, { value }) => $.evolve({ opens: value, error: null }),
    UpdatedCloses: ($, { value }) => $.evolve({ closes: value, error: null }),
    ClickedByHand: ($) => {
      const state = windowState($.props.competition, new Date($.reads.now));

      return $.evolve({ saved: false, error: null }).run(
        UpdateCompetition.make({ id: $.props.competition.id, body: windowChange[state]() }).pipe(
          Command.match({
            onSuccess: () => SubmissionsMessage.Succeeded(),
            onFailure: (error) =>
              SubmissionsMessage.Failed({
                message: errorText(
                  error,
                  { CompetitionWindowInvalid: "Submissions have to close after they open." },
                  "Couldn't save the times. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    Submitted: ($) => {
      const zone = $.props.competition.time_zone;

      return $.evolve({ saved: false, error: null }).run(
        UpdateCompetition.make({
          id: $.props.competition.id,
          body: { opens_at: instantOf($.model.opens, zone), closes_at: instantOf($.model.closes, zone) },
        }).pipe(
          Command.match({
            onSuccess: () => SubmissionsMessage.Succeeded(),
            onFailure: (error) =>
              SubmissionsMessage.Failed({
                message: errorText(
                  error,
                  { CompetitionWindowInvalid: "Submissions have to close after they open." },
                  "Couldn't save the times. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    Succeeded: ($) => $.evolve({ saved: true, error: null }),
    Failed: ($, { message }) => $.evolve({ saved: false, error: message }),
  },
  view: (h, model) => {
    const { competition, canWrite } = h.props;
    const pending = h.isRunning(UpdateCompetition);
    const zone = competition.time_zone;
    const now = new Date(h.reads.now);
    const state = windowState(competition, now);

    const unchanged =
      model.opens === wallClockOf(competition.opens_at, zone) &&
      model.closes === wallClockOf(competition.closes_at, zone);

    return SettingsForm(h, {
      title: "Submissions",
      description: h.span
        .class("flex items-start gap-2")
        .children(
          h.span.attr("aria-hidden", "true").class(`mt-[7px] size-1.5 shrink-0 rounded-full ${windowDot[state]}`),
          submissionsText(competition, now),
        ),
      aside: canWrite
        ? UiButton(h, {
            "data-agent-confirm": byHand[state],
            disabled: pending,
            onClick: SubmissionsMessage.ClickedByHand(),
            children: byHand[state],
          })
        : undefined,
      canWrite,
      saved: model.saved && unchanged,
      error: model.error,
      hint: `Times in ${zoneName(zone)}. Leave closing empty for no deadline.`,
      disabled: pending || unchanged,
      pending,
      onSubmit: SubmissionsMessage.Submitted(),
      children: h.fieldset
        .disabled(!canWrite)
        .class("grid gap-4 sm:grid-cols-2")
        .children(
          WallClockInput(h, {
            idPrefix: h.id("opens"),
            label: "Opens",
            value: model.opens,
            disabled: !canWrite,
            onChange: (value) => SubmissionsMessage.UpdatedOpens({ value }),
          }),
          WallClockInput(h, {
            idPrefix: h.id("closes"),
            label: "Closes",
            value: model.closes,
            disabled: !canWrite,
            onChange: (value) => SubmissionsMessage.UpdatedCloses({ value }),
          }),
        ),
    });
  },
});
