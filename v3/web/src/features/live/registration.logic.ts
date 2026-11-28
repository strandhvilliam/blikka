import type { ErrorTag } from "@/api/client.ts";

// What the Api says about a participant number someone typed: nobody has it, an organizer added someone with it in
// advance, or someone has registered with it.
export type ReferenceLookup = "free" | "added" | "registered";

export type RegistrationStep<Participant> =
  // The Api hasn't said yet whether this browser has registered.
  | { step: "loading" }
  | { step: "registered"; participant: Participant }
  | { step: "closed" }
  | { step: "welcome" }
  // An event where people type the number they were given asks for it first. It's the only step that looks a
  // number up.
  | { step: "number"; taken: boolean }
  // claim: an organizer added someone with this number in advance, and they now register as that person.
  | { step: "details"; reference: number | null; claim: boolean };

export const registrationStep = <Participant>(at: {
  // undefined while loading, null when this browser hasn't registered.
  participant: Participant | null | undefined;
  closed: boolean;
  pastWelcome: boolean;
  // The event's reference_mode is "typed".
  typed: boolean;
  // The number in the URL.
  number: number | undefined;
  lookup: ReferenceLookup | undefined;
}): RegistrationStep<Participant> => {
  if (at.participant === undefined) {
    return { step: "loading" };
  }

  if (at.participant !== null) {
    return { step: "registered", participant: at.participant };
  }

  if (at.closed) {
    return { step: "closed" };
  }

  if (!at.pastWelcome) {
    return { step: "welcome" };
  }

  if (!at.typed) {
    return { step: "details", reference: null, claim: false };
  }

  if (at.number !== undefined && (at.lookup === "free" || at.lookup === "added")) {
    return { step: "details", reference: at.number, claim: at.lookup === "added" };
  }

  return { step: "number", taken: at.number !== undefined && at.lookup === "registered" };
};

// What the details form asks for beyond a name and an email. Claiming a row added in advance starts without class
// and division, since the organizer may have set them, and nobody is asked for a number from a list until the Api
// says their email is on one.
export type DetailsAsks = { groups: boolean; listNumber: boolean };

export const askedForNothing: DetailsAsks = { groups: false, listNumber: false };

// The Api is what knows what's missing, and says so by refusing the registration.
export const asksAfter = (asks: DetailsAsks, refused: ErrorTag | undefined): DetailsAsks => {
  if (refused === "ReferenceRequired") {
    return { ...asks, listNumber: true };
  }

  if (refused === "ClassRequired" || refused === "DivisionRequired") {
    return { ...asks, groups: true };
  }

  return asks;
};

export const detailsForm = (
  competition: { classes: ReadonlyArray<{ id: string }>; divisions: ReadonlyArray<{ id: string }> },
  askedFor: DetailsAsks,
  picked: {
    claim: boolean;
    guest: { name: string; email: string } | null;
    // The number from the number step, in an event where people type theirs.
    reference: number | null;
    // The number typed into the form itself, by someone on the list.
    listNumber: number | null;
    classId: string | null;
    divisionId: string | null;
  },
) => {
  const groups = !picked.claim || askedFor.groups;
  const showsClasses = groups && competition.classes.length > 0;
  const showsDivisions = groups && competition.divisions.length > 0;
  const reference = picked.reference ?? (askedFor.listNumber ? picked.listNumber : null);

  return {
    showsClasses,
    showsDivisions,
    showsListNumber: askedFor.listNumber,
    // The number sent with the registration.
    reference,
    incomplete:
      (picked.guest !== null && ((!picked.claim && !picked.guest.name.trim()) || !picked.guest.email.trim())) ||
      (showsClasses && !picked.classId) ||
      (showsDivisions && !picked.divisionId) ||
      (askedFor.listNumber && reference === null),
  };
};
