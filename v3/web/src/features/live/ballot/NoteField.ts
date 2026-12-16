import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type { BallotVote } from "@/api/ballots.ts";
import { trustedJson } from "@/api/client.ts";
import type { RoundRules } from "@/api/rounds.ts";
import { IconMessage } from "@/components/icons.ts";
import { UiTextarea } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";

const NoteFieldMessage = UiSchema.TaggedEnum({
  SyncedProps: { entryChanged: Schema.Boolean, serverNote: Schema.String },
  Edited: { text: Schema.String },
  DebounceElapsed: { text: Schema.String },
  Blurred: {},
});

const DebounceNoteSave = Command.make(
  "NoteFieldDebounce",
  { args: { text: Schema.String }, mode: "switch" },
  ({ text }) => Effect.sleep("700 millis").pipe(Effect.as(NoteFieldMessage.DebounceElapsed({ text }))),
);

export const NoteFieldEvents = UiSchema.TaggedEnum({
  SavedNote: { note: Schema.NullOr(Schema.String) },
});

export const NoteField = Html.component({
  name: "BallotNoteField",
  props: Schema.Struct({
    entryId: Schema.String,
    rules: trustedJson<RoundRules>(),
    vote: trustedJson<BallotVote | undefined>(),
    locked: Schema.Boolean,
    dark: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({
    draft: Schema.String,
    status: Schema.Literals(["idle", "saving", "saved"]),
  }),
  message: NoteFieldMessage,
  events: NoteFieldEvents,
}).make({
  init: ($) => ({
    draft: $.props.vote?.note ?? "",
    status: "idle",
  }),
  onPropsChange: (props, previous) => {
    const nextNote = props.vote?.note ?? "";
    const prevNote = previous.vote?.note ?? "";

    if (props.entryId !== previous.entryId) {
      return NoteFieldMessage.SyncedProps({ entryChanged: true, serverNote: nextNote });
    }

    if (nextNote !== prevNote) {
      return NoteFieldMessage.SyncedProps({ entryChanged: false, serverNote: nextNote });
    }

    return undefined;
  },
  update: {
    SyncedProps: ($, { entryChanged, serverNote }) => {
      if (entryChanged) {
        return $.evolve({ draft: serverNote, status: "idle" }).run(Command.interrupt(DebounceNoteSave));
      }

      if ($.model.status !== "saving") {
        return $.evolve({ draft: serverNote });
      }

      return $.model;
    },
    Edited: ($, { text }) => $.evolve({ draft: text, status: "saving" }).run(DebounceNoteSave.make({ text })),
    DebounceElapsed: ($, { text }) => {
      const trimmed = text.trim();
      const serverTrimmed = ($.props.vote?.note ?? "").trim();

      if (trimmed === serverTrimmed) {
        return $.evolve({ status: "idle" });
      }

      return $.evolve({ status: "saved" }).emit(NoteFieldEvents.SavedNote({ note: trimmed.length > 0 ? text : null }));
    },
    Blurred: ($) => {
      const text = $.model.draft;
      const trimmed = text.trim();
      const serverTrimmed = ($.props.vote?.note ?? "").trim();

      if (trimmed === serverTrimmed) {
        return $.evolve({ status: "idle" }).run(Command.interrupt(DebounceNoteSave));
      }

      return $.evolve({ status: "saved" })
        .run(Command.interrupt(DebounceNoteSave))
        .emit(NoteFieldEvents.SavedNote({ note: trimmed.length > 0 ? text : null }));
    },
  },
  view: (h, model) => {
    const { rules, vote, locked } = h.props;
    const dark = Boolean(h.props.dark);
    const canWriteNote = !locked && vote !== undefined;

    return h.div.class("flex flex-col gap-2").children(
      h.div
        .class("flex items-center justify-between gap-2")
        .children(
          h.span
            .class(`flex items-center gap-1.5 text-xs font-medium ${dark ? "text-white/65" : "text-muted-foreground"}`)
            .children(IconMessage(h, { size: 14 }), m.vote_note_label()),
          model.status !== "idle" && canWriteNote
            ? h.span
                .class(`font-mono text-[0.6875rem] ${dark ? "text-white/55" : "text-muted-foreground"}`)
                .children(model.status === "saving" ? m.vote_note_saving() : m.vote_note_saved())
            : null,
        ),
      canWriteNote
        ? UiTextarea(h, {
            "aria-label": m.vote_note_label(),
            maxLength: 1000,
            placeholder: m.vote_note_placeholder(),
            value: model.draft,
            onInput: (text) => NoteFieldMessage.Edited({ text }),
            onBlur: NoteFieldMessage.Blurred(),
            class: `min-h-24 max-h-48 resize-none rounded-xl text-sm ${
              dark ? "border-white/15! bg-white/[0.06]! text-white! placeholder:text-white/35!" : ""
            }`,
          })
        : locked
          ? model.draft
            ? h.p
                .class(
                  `rounded-xl px-3 py-2.5 text-sm whitespace-pre-wrap ${
                    dark ? "bg-white/[0.06] text-white/90" : "bg-muted/60 text-foreground"
                  }`,
                )
                .children(model.draft)
            : null
          : h.p
              .class(
                `rounded-xl border border-dashed px-3 py-3 text-xs ${
                  dark
                    ? "border-white/14 bg-white/[0.03] text-white/55"
                    : "border-border bg-muted/35 text-muted-foreground"
                }`,
              )
              .children(rules.method === "rating" ? m.vote_note_rate_first() : m.vote_note_pick_first()),
    );
  },
});
