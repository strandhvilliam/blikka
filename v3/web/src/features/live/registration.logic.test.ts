import { expect, test } from "bun:test";
import { askedForNothing, asksAfter, detailsForm, registrationStep } from "./registration.logic.ts";

const me = { id: "p1" };

const none = {
  participant: null,
  closed: false,
  pastWelcome: true,
  typed: false,
  number: undefined,
  lookup: undefined,
};

const groups = { classes: [{ id: "c1" }], divisions: [{ id: "d1" }] };

const nothing = { claim: false, guest: null, reference: null, listNumber: null, classId: null, divisionId: null };

test("nothing shows until the Api has said whether this browser is registered", () => {
  expect(registrationStep({ ...none, participant: undefined })).toEqual({ step: "loading" });
});

test("someone registered sees their registration, also after the event has closed", () => {
  expect(registrationStep({ ...none, participant: me, closed: true })).toEqual({ step: "registered", participant: me });
});

test("a closed event registers no one, typed numbers or not", () => {
  expect(registrationStep({ ...none, closed: true })).toEqual({ step: "closed" });
  expect(registrationStep({ ...none, closed: true, typed: true, number: 7, lookup: "free" })).toEqual({
    step: "closed",
  });
});

test("someone new is welcomed until they accept the terms and go on", () => {
  expect(registrationStep({ ...none, pastWelcome: false })).toEqual({ step: "welcome" });
  expect(registrationStep({ ...none, pastWelcome: false, typed: true, number: 7, lookup: "free" })).toEqual({
    step: "welcome",
  });
});

test("an event that assigns numbers goes straight to the details", () => {
  expect(registrationStep(none)).toEqual({ step: "details", reference: null, claim: false });
});

test("an event with typed numbers asks for the number until the lookup says it can be used", () => {
  const typed = { ...none, typed: true };

  expect(registrationStep(typed)).toEqual({ step: "number", taken: false });
  expect(registrationStep({ ...typed, number: 7 })).toEqual({ step: "number", taken: false });
  expect(registrationStep({ ...typed, number: 7, lookup: "registered" })).toEqual({ step: "number", taken: true });
});

test("a free number registers as new, and one added in advance is claimed", () => {
  const typed = { ...none, typed: true, number: 7 };

  expect(registrationStep({ ...typed, lookup: "free" })).toEqual({ step: "details", reference: 7, claim: false });
  expect(registrationStep({ ...typed, lookup: "added" })).toEqual({ step: "details", reference: 7, claim: true });
});

test("the Api asks for class and division, or the list number, by refusing; anything else changes nothing", () => {
  expect(asksAfter(askedForNothing, "ClassRequired")).toEqual({ groups: true, listNumber: false });
  expect(asksAfter(askedForNothing, "DivisionRequired")).toEqual({ groups: true, listNumber: false });
  expect(asksAfter(askedForNothing, "ReferenceRequired")).toEqual({ groups: false, listNumber: true });
  expect(asksAfter(askedForNothing, "ReferenceTaken")).toBe(askedForNothing);
  expect(asksAfter(askedForNothing, undefined)).toBe(askedForNothing);
});

test("class and division are asked for only in an event that has them, and in a claim once the Api says so", () => {
  expect(detailsForm({ classes: [], divisions: [] }, askedForNothing, nothing)).toEqual({
    showsClasses: false,
    showsDivisions: false,
    showsListNumber: false,
    reference: null,
    incomplete: false,
  });

  expect(detailsForm(groups, askedForNothing, nothing)).toMatchObject({
    showsClasses: true,
    showsDivisions: true,
    incomplete: true,
  });
  expect(detailsForm(groups, askedForNothing, { ...nothing, classId: "c1" }).incomplete).toBe(true);
  expect(detailsForm(groups, askedForNothing, { ...nothing, classId: "c1", divisionId: "d1" }).incomplete).toBe(false);

  const claim = { ...nothing, claim: true };

  expect(detailsForm(groups, askedForNothing, claim)).toMatchObject({ showsClasses: false, incomplete: false });
  expect(detailsForm(groups, { groups: true, listNumber: false }, claim)).toMatchObject({
    showsClasses: true,
    incomplete: true,
  });
});

test("someone signed in, with Google or otherwise, needs no name or email; a guest needs both", () => {
  const empty = { classes: [], divisions: [] };
  const guest = (name: string, email: string) => ({ ...nothing, guest: { name, email } });

  expect(detailsForm(empty, askedForNothing, nothing).incomplete).toBe(false);
  expect(detailsForm(empty, askedForNothing, guest("", "")).incomplete).toBe(true);
  expect(detailsForm(empty, askedForNothing, guest("Ada", " ")).incomplete).toBe(true);
  expect(detailsForm(empty, askedForNothing, guest(" ", "ada@example.com")).incomplete).toBe(true);
  expect(detailsForm(empty, askedForNothing, guest("Ada", "ada@example.com")).incomplete).toBe(false);
  expect(detailsForm(empty, askedForNothing, { ...guest("", "ada@example.com"), claim: true }).incomplete).toBe(false);
});

test("the number sent is the one from the number step, or the list number once it's asked for", () => {
  const onTheList = asksAfter(askedForNothing, "ReferenceRequired");
  const empty = { classes: [], divisions: [] };

  expect(detailsForm(empty, askedForNothing, { ...nothing, listNumber: 9 }).reference).toBe(null);
  expect(detailsForm(empty, onTheList, nothing)).toMatchObject({
    showsListNumber: true,
    reference: null,
    incomplete: true,
  });
  expect(detailsForm(empty, onTheList, { ...nothing, listNumber: 9 })).toMatchObject({
    reference: 9,
    incomplete: false,
  });
  expect(detailsForm(empty, onTheList, { ...nothing, reference: 7, listNumber: 9 }).reference).toBe(7);
});
