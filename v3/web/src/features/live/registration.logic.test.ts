import { expect, test } from "bun:test";
import { asksAfter, detailsAsks, detailsForm, registrationStep } from "./registration.logic.ts";

const me = { id: "p1" };
const none = { participant: null, closed: false, typed: false, number: undefined, lookup: undefined };
const groups = { classes: [{ id: "c1" }], divisions: [{ id: "d1" }] };
const nothing = { reference: null, listNumber: null, classId: null, divisionId: null };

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

test("a claim asks for class and division only once the Api says one is missing", () => {
  const claim = detailsAsks(true);

  expect(detailsAsks(false)).toEqual({ groups: true, listNumber: false });
  expect(claim).toEqual({ groups: false, listNumber: false });
  expect(asksAfter(claim, "ClassRequired")).toEqual({ groups: true, listNumber: false });
  expect(asksAfter(claim, "DivisionRequired")).toEqual({ groups: true, listNumber: false });
});

test("the form asks for the list number once the Api says the email is on the list", () => {
  expect(asksAfter(detailsAsks(false), "ReferenceRequired")).toEqual({ groups: true, listNumber: true });
});

test("any other refusal leaves the form as it was", () => {
  const asks = detailsAsks(true);

  expect(asksAfter(asks, "ReferenceTaken")).toBe(asks);
  expect(asksAfter(asks, undefined)).toBe(asks);
});

test("class and division are asked for only in an event that has them", () => {
  const asks = detailsAsks(false);

  expect(detailsForm({ classes: [], divisions: [] }, asks, nothing)).toEqual({
    showsClasses: false,
    showsDivisions: false,
    reference: null,
    incomplete: false,
  });

  expect(detailsForm(groups, asks, nothing)).toMatchObject({
    showsClasses: true,
    showsDivisions: true,
    incomplete: true,
  });
  expect(detailsForm(groups, asks, { ...nothing, classId: "c1" }).incomplete).toBe(true);
  expect(detailsForm(groups, asks, { ...nothing, classId: "c1", divisionId: "d1" }).incomplete).toBe(false);
  expect(detailsForm(groups, detailsAsks(true), nothing)).toMatchObject({ showsClasses: false, incomplete: false });
});

test("the number sent is the one from the number step, or the list number once it's asked for", () => {
  const onTheList = asksAfter(detailsAsks(false), "ReferenceRequired");
  const empty = { classes: [], divisions: [] };

  expect(detailsForm(empty, detailsAsks(false), { ...nothing, listNumber: 9 }).reference).toBe(null);
  expect(detailsForm(empty, onTheList, nothing)).toMatchObject({ reference: null, incomplete: true });
  expect(detailsForm(empty, onTheList, { ...nothing, listNumber: 9 })).toMatchObject({
    reference: 9,
    incomplete: false,
  });
  expect(detailsForm(empty, onTheList, { ...nothing, reference: 7, listNumber: 9 }).reference).toBe(7);
});
