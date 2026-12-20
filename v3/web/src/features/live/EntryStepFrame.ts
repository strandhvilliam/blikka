import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Component from "effect/ui/Component";
import type * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";
import type { ErrorTag } from "@/api/client.ts";
import { GUEST_DETAILS_KEY, type GuestDetails, type LiveCompetition } from "@/api/live.ts";
import type { SessionUser } from "@/api/session.ts";
import { FormError } from "@/components/FormError.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { toChildren, type UiChildren } from "@/components/ui/types.ts";
import { splitName } from "@/lib/names.ts";
import { parseReference } from "@/lib/reference.ts";
import { store, stored } from "@/lib/storage.ts";
import { m } from "@/paraglide/messages.js";
import { ENTRY_STEPS, type EntryAnswers, type EntryStep, refusalStep } from "./entry.logic.ts";
import { releaseKeyboard } from "./keyboard.ts";

export const EntryAskedSchema = Schema.Struct({
  listNumber: Schema.Boolean,
  class: Schema.Boolean,
  division: Schema.Boolean,
});

export const EntryDraftSchema = Schema.Struct({
  number: Schema.NullOr(Schema.Number),
  claim: Schema.Boolean,
  typedFirstName: Schema.UndefinedOr(Schema.String),
  typedLastName: Schema.UndefinedOr(Schema.String),
  typedName: Schema.UndefinedOr(Schema.String),
  typedEmail: Schema.UndefinedOr(Schema.String),
  listNumber: Schema.String,
  classId: Schema.NullOr(Schema.String),
  divisionId: Schema.NullOr(Schema.String),
  asked: EntryAskedSchema,
  termsAccepted: Schema.Boolean,
});

export type EntryDraft = typeof EntryDraftSchema.Type;

export const initialEntryDraft: EntryDraft = {
  number: null,
  claim: false,
  typedFirstName: undefined,
  typedLastName: undefined,
  typedName: undefined,
  typedEmail: undefined,
  listNumber: "",
  classId: null,
  divisionId: null,
  asked: { listNumber: false, class: false, division: false },
  termsAccepted: false,
};

const StoredEntryDraftSchema = Schema.fromJsonString(
  Schema.Struct({
    number: Schema.optional(Schema.NullOr(Schema.Number)),
    claim: Schema.optional(Schema.Boolean),
    typedFirstName: Schema.optional(Schema.String),
    typedLastName: Schema.optional(Schema.String),
    typedName: Schema.optional(Schema.String),
    typedEmail: Schema.optional(Schema.String),
    listNumber: Schema.optional(Schema.String),
    classId: Schema.optional(Schema.NullOr(Schema.String)),
    divisionId: Schema.optional(Schema.NullOr(Schema.String)),
    asked: Schema.optional(EntryAskedSchema),
    termsAccepted: Schema.optional(Schema.Boolean),
  }),
);

const StoredGuestSchema = Schema.fromJsonString(
  Schema.Struct({
    name: Schema.optional(Schema.String),
    first_name: Schema.optional(Schema.String),
    last_name: Schema.optional(Schema.String),
    email: Schema.optional(Schema.String),
  }),
);

const entryStorageKey = (competitionId: string) => `blikka:entry:${competitionId}`;

export const forgetEntry = (competitionId: string): void => {
  const key = entryStorageKey(competitionId);

  store("local", key, null);
  store("session", key, null);
};

export const readEntryDraft = (competitionId: string): EntryDraft => {
  const key = entryStorageKey(competitionId);
  const raw = stored("local", key) ?? stored("session", key);

  if (!raw) {
    return initialEntryDraft;
  }

  const parsed = Schema.decodeOption(StoredEntryDraftSchema)(raw);

  if (Option.isNone(parsed)) {
    return initialEntryDraft;
  }

  const data = parsed.value;

  return {
    number: data.number ?? null,
    claim: data.claim ?? false,
    typedFirstName: data.typedFirstName,
    typedLastName: data.typedLastName,
    typedName: data.typedName,
    typedEmail: data.typedEmail,
    listNumber: data.listNumber ?? "",
    classId: data.classId ?? null,
    divisionId: data.divisionId ?? null,
    asked: data.asked ?? initialEntryDraft.asked,
    termsAccepted: data.termsAccepted ?? false,
  };
};

export const writeEntryDraft = (competitionId: string, draft: EntryDraft): void => {
  store("local", entryStorageKey(competitionId), JSON.stringify(draft));
};

export const readRememberedGuest = (): GuestDetails => {
  const saved = stored("local", GUEST_DETAILS_KEY);

  if (!saved) {
    return { first_name: "", last_name: "", email: "" };
  }

  const parsed = Schema.decodeOption(StoredGuestSchema)(saved);

  if (Option.isNone(parsed)) {
    return { first_name: "", last_name: "", email: "" };
  }

  const { name, first_name, last_name, email } = parsed.value;

  if (first_name === undefined && name) {
    return { ...splitName(name), email: email ?? "" };
  }

  return {
    first_name: first_name ?? "",
    last_name: last_name ?? "",
    email: email ?? "",
  };
};

export const entryAnswersOf = (
  draft: EntryDraft,
  competition: LiveCompetition,
  session: SessionUser | null,
  remembered: GuestDetails,
): EntryAnswers => {
  const legacy = draft.typedName === undefined ? undefined : splitName(draft.typedName);

  return {
    number: draft.number,
    claim: draft.claim,
    firstName: draft.typedFirstName ?? legacy?.first_name ?? remembered.first_name,
    lastName: draft.typedLastName ?? legacy?.last_name ?? remembered.last_name,
    email: session?.email ?? draft.typedEmail ?? remembered.email,
    listNumber: parseReference(competition.reference_prefix, draft.listNumber),
    classId: draft.classId,
    divisionId: draft.divisionId,
    asked: draft.asked,
  };
};

export const refusalText = (refused: ErrorTag | "failed") => {
  const texts: Partial<Record<ErrorTag | "failed", string>> = {
    RegistrationClosed: m.live_entry_refused_closed(),
    AlreadyRegistered: m.live_entry_refused_email_taken(),
    RegistrationMismatch: m.live_entry_refused_mismatch(),
    ReferenceTaken: m.live_entry_refused_number_taken(),
    ClassRequired: m.live_entry_refused_class_required(),
    ClassNotFound: m.live_entry_refused_class_gone(),
    DivisionRequired: m.live_entry_refused_division_required(),
    DivisionNotFound: m.live_entry_refused_division_gone(),
  };

  return texts[refused];
};

export const refusalForStep = (
  refused: ErrorTag | "failed" | null,
  steps: ReadonlyArray<EntryStep>,
  step: EntryStep,
): ErrorTag | "failed" | null => {
  if (!refused || refusalStep(refused === "failed" ? undefined : refused, [...steps]) !== step) {
    return null;
  }

  return refused;
};

export const nudge = (element: HTMLElement | null) => {
  if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }

  for (const running of element.getAnimations()) {
    running.cancel();
  }

  element.animate(
    { transform: ["translateX(0)", "translateX(-3px)", "translateX(3px)", "translateX(-2px)", "translateX(0)"] },
    { duration: 240, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
  );
};

const SlideStepMount = Mount.make(
  "EntrySlideStep",
  { args: { step: Schema.String } },
  (element: HTMLElement, initialArgs, changes) => {
    let previousStep: string | null = null;

    const runStepEffects = (nextStep: string) => {
      releaseKeyboard();

      const from = previousStep;

      previousStep = nextStep;

      // Never slide on cold load or refresh — only when moving between steps.
      if (from === null || from === nextStep) {
        return;
      }

      const nextIdx = ENTRY_STEPS.findIndex((s) => s === nextStep);
      const fromIdx = ENTRY_STEPS.findIndex((s) => s === from);
      const forward = nextIdx > fromIdx;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const currentOpacity = Number.parseFloat(window.getComputedStyle(element).opacity);
      const startOpacity = Number.isFinite(currentOpacity) && currentOpacity < 0.95 ? currentOpacity : 0.25;

      for (const running of element.getAnimations()) {
        running.cancel();
      }

      element.animate(
        reduced
          ? { opacity: [startOpacity, 1] }
          : { opacity: [startOpacity, 1], transform: [`translateX(${forward ? 12 : -12}px)`, "translateX(0)"] },
        { duration: reduced ? 140 : 180, easing: reduced ? "ease" : "cubic-bezier(0.23, 1, 0.32, 1)" },
      );
    };

    runStepEffects(initialArgs.step);

    return Stream.runForEach(changes, ({ step }) =>
      Effect.sync(() => {
        if (step !== previousStep) {
          runStepEffects(step);
        }
      }),
    ).pipe(Effect.as(Component.noop));
  },
);

export const NudgeElement = Mount.make(
  "EntryNudgeElement",
  { args: { seq: Schema.Number } },
  (element: HTMLElement, initialArgs, changes) => {
    let lastSeq = initialArgs.seq;

    return Stream.runForEach(changes, ({ seq }) =>
      Effect.sync(() => {
        if (seq > lastSeq) {
          lastSeq = seq;
          nudge(element);
        }
      }),
    ).pipe(Effect.as(Component.noop));
  },
);

const FocusStepHeading = Mount.make("EntryFocusStepHeading", {}, (heading: HTMLElement) =>
  Effect.sync(() => {
    if (!heading.closest("form")?.contains(document.activeElement)) {
      heading.focus({ preventScroll: true });
    }

    return Component.noop;
  }),
);

export const group = "flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-card shadow-(--pane-shadow)";

export const cellField =
  "[&_[data-slot=input]]:border-transparent [&_[data-slot=input]]:bg-card [&_[data-slot=input]]:outline-none";

export const rowField =
  "group/row flex cursor-text flex-col gap-0.5 px-4 pt-2.5 pb-2 transition-colors duration-150 ease-out focus-within:bg-foreground/[0.025]";

export const rowLabel =
  "text-xs leading-tight font-medium text-muted-foreground transition-colors duration-150 ease-out group-focus-within/row:text-foreground group-data-invalid/row:text-destructive";

export const rowInput =
  "h-auto min-w-0 rounded-none border-0 bg-transparent px-0 py-0.5 text-base leading-snug shadow-none focus-visible:outline-none";

export const StepScreen = <M>(
  h: Html.H<M>,
  opts: {
    readonly step: EntryStep;
    readonly titleId?: string | undefined;
    readonly title: string;
    readonly description?: string | false | null | undefined;
    readonly children: UiChildren<M>;
    readonly error?: string | false | null | undefined;
    readonly action: UiChildren<M>;
    readonly onSubmit: M;
  },
) => {
  let heading = h.h1
    .attr("tabindex", "-1")
    .class("text-[1.75rem] leading-[1.15] font-semibold tracking-tight text-balance outline-none wrap-anywhere")
    .onMount(FocusStepHeading());

  if (opts.titleId) {
    heading = heading.attr("id", opts.titleId);
  }

  return h.form
    .attr("novalidate", "")
    .class("flex flex-1 flex-col")
    .on("submit", opts.onSubmit)
    .children(
      h.div
        .class("flex flex-col")
        .onMount(SlideStepMount({ step: opts.step }))
        .children(
          h.div
            .class("flex flex-col gap-2 text-center")
            .children(
              heading.children(opts.title),
              opts.description ? h.p.class("text-pretty text-muted-foreground").children(opts.description) : null,
            ),
          h.div.class("mt-6 flex flex-col gap-4").children(...toChildren(opts.children)),
        ),
      h.div
        .class(
          "sticky bottom-0 -mx-4 mt-auto flex flex-col gap-3 bg-muted px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] before:pointer-events-none before:absolute before:inset-x-0 before:-top-6 before:h-6 before:bg-linear-to-t before:from-muted sm:-mx-5 sm:px-5 sm:pb-8",
        )
        .children(FormError(h, opts.error), ...toChildren(opts.action)),
    );
};

export const ContinueButton = <M>(
  h: Html.H<M>,
  opts: {
    readonly pending?: boolean | undefined;
  } = {},
) =>
  UiButton(h, {
    type: "submit",
    variant: "solid",
    pending: opts.pending,
    class: "h-12 text-base",
    children: m.live_continue(),
  });
