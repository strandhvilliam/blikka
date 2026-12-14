import * as Match from "effect/Match";
import type { ErrorTag } from "@/api/client.ts";
import { isValidEmail } from "@/lib/email.ts";

// One question per screen, in this order. Only the steps that apply to the event and the person are asked.
export const ENTRY_STEPS = ["number", "you", "list-number", "class", "division", "confirm"] as const;

export type EntryStep = (typeof ENTRY_STEPS)[number];

export const isEntryStep = (step: string): step is EntryStep => ENTRY_STEPS.some((known) => known === step);

export type EntryAnswers = {
  // The number from the number step, once the Api said it can be used.
  number: number | null;
  // An organizer added someone with that number in advance, and this person registers as them.
  claim: boolean;
  firstName: string;
  lastName: string;
  email: string;
  // The number typed by someone on the list, in an event that assigns numbers.
  listNumber: number | null;
  classId: string | null;
  divisionId: string | null;
  // What the Api asked for by refusing: the list number, and class or division in a claim.
  asked: { listNumber: boolean; class: boolean; division: boolean };
};

// Claiming a row an organizer added in advance: either by a typed number lookup, or by email after ReferenceRequired.
export const isClaiming = (answers: Pick<EntryAnswers, "claim" | "asked">) => answers.claim || answers.asked.listNumber;

export type EntryEvent = {
  // The event's reference_mode is "typed".
  typed: boolean;
  // Not signed in: name and email are asked for, since there's no account to give them.
  guest: boolean;
  // Signed in with an account that has no name, as an email-code account starts: the name is asked for alone.
  nameless: boolean;
  hasClasses: boolean;
  hasDivisions: boolean;
};

export const entrySteps = (event: EntryEvent, answers: EntryAnswers): EntryStep[] => {
  // A claim starts without class and division, since the organizer may have set either or both.
  const claiming = isClaiming(answers);

  const applies: Record<EntryStep, boolean> = {
    number: event.typed,
    you: event.guest || event.nameless,
    "list-number": !event.typed && answers.asked.listNumber,
    class: event.hasClasses && (!claiming || answers.asked.class),
    division: event.hasDivisions && (!claiming || answers.asked.division),
    confirm: true,
  };

  return ENTRY_STEPS.filter((step) => applies[step]);
};

// Both names, as registering asks for both.
export const hasName = (answers: Pick<EntryAnswers, "firstName" | "lastName">) =>
  answers.firstName.trim() !== "" && answers.lastName.trim() !== "";

export const noAnswers: EntryAnswers = {
  number: null,
  claim: false,
  firstName: "",
  lastName: "",
  email: "",
  listNumber: null,
  classId: null,
  divisionId: null,
  asked: { listNumber: false, class: false, division: false },
};

// Where the landing's buttons lead. The first step never needs an earlier answer.
export const firstEntryStep = (event: EntryEvent) => entrySteps(event, noAnswers)[0] ?? "confirm";

// Whether a step has its answer. Confirm never has: it's where the registration is sent.
export const answered = (step: EntryStep, answers: EntryAnswers) => {
  switch (step) {
    case "number":
      return answers.number !== null;
    case "you":
      return isValidEmail(answers.email) && (isClaiming(answers) || hasName(answers));
    case "list-number":
      return answers.listNumber !== null;
    case "class":
      return answers.classId !== null;
    case "division":
      return answers.divisionId !== null;
    case "confirm":
      return false;
  }
};

// The step to show for the one asked for: itself when it applies and every step before it is answered, otherwise
// the first one still open.
export const stepToShow = (asked: string, steps: EntryStep[], answers: EntryAnswers): EntryStep => {
  const open = steps.find((step) => !answered(step, answers)) ?? "confirm";

  if (!isEntryStep(asked) || !steps.includes(asked)) {
    return open;
  }

  return steps.indexOf(asked) <= steps.indexOf(open) ? asked : open;
};

// Continue goes to the next step still open, so a guest whose details were remembered, or someone back from an edit,
// skips what's answered. Confirm lists it all with a way back to each.
export const stepAfter = (step: EntryStep, steps: EntryStep[], answers: EntryAnswers): EntryStep =>
  steps.slice(steps.indexOf(step) + 1).find((next) => !answered(next, answers)) ?? "confirm";

export const stepBefore = (step: EntryStep, steps: EntryStep[]): EntryStep | null =>
  steps[steps.indexOf(step) - 1] ?? null;

// The Api is what knows what's missing, and says so by refusing the registration.
export const askedAfter = (asked: EntryAnswers["asked"], refused: ErrorTag | undefined): EntryAnswers["asked"] => {
  if (refused === "ReferenceRequired") {
    return { ...asked, listNumber: true };
  }

  if (refused === "ClassRequired") {
    return { ...asked, class: true };
  }

  if (refused === "DivisionRequired") {
    return { ...asked, division: true };
  }

  return asked;
};

const refusedAt: Partial<Record<ErrorTag, EntryStep>> = {
  ReferenceRequired: "list-number",
  ClassRequired: "class",
  ClassNotFound: "class",
  DivisionRequired: "division",
  DivisionNotFound: "division",
  AlreadyRegistered: "you",
  GuestDetailsRequired: "you",
};

// The step that caused a refusal, where it's shown. Pass the steps worked out after the refusal, since it can add
// one. What no step can fix stays on confirm.
export const refusalStep = (refused: ErrorTag | undefined, steps: EntryStep[]): EntryStep => {
  const at = Match.value(refused).pipe(
    Match.when("ReferenceTaken", () => (steps.includes("number") ? "number" : "list-number")),
    Match.when("RegistrationMismatch", () => (steps.includes("list-number") ? "list-number" : "you")),
    Match.orElse((tag) => (tag ? refusedAt[tag] : undefined)),
  );

  return at && steps.includes(at) ? at : "confirm";
};

// The number sent with the registration: the typed one, or the list number once the Api asked for it.
export const referenceToSend = (answers: EntryAnswers) =>
  answers.number ?? (answers.asked.listNumber ? answers.listNumber : null);
