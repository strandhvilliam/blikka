import { expect, test } from "bun:test";
import {
  askedAfter,
  entrySteps,
  firstEntryStep,
  isClaiming,
  noAnswers,
  referenceToSend,
  refusalStep,
  stepAfter,
  stepBefore,
  stepToShow,
} from "./entry.logic.ts";

const blank = noAnswers;

const plain = { typed: false, guest: true, nameless: false, hasClasses: false, hasDivisions: false };
const grouped = { ...plain, hasClasses: true, hasDivisions: true };
const typed = { ...plain, typed: true };

test("a guest in an event without classes gives their name and email, then confirms", () => {
  expect(entrySteps(plain, blank)).toEqual(["you", "confirm"]);
});

test("a guest in an event with classes and divisions picks one of each", () => {
  expect(entrySteps(grouped, blank)).toEqual(["you", "class", "division", "confirm"]);
});

test("someone signed in, with Google or otherwise, isn't asked who they are", () => {
  expect(entrySteps({ ...grouped, guest: false }, blank)).toEqual(["class", "division", "confirm"]);
  expect(entrySteps({ ...plain, guest: false }, blank)).toEqual(["confirm"]);
});

test("someone signed in with an account that has no name is asked for it, and can edit it", () => {
  const event = { ...grouped, guest: false, nameless: true };

  expect(entrySteps(event, blank)).toEqual(["you", "class", "division", "confirm"]);
  // Their email is the account's, so the name alone answers the step.
  expect(stepToShow("confirm", entrySteps(event, blank), { ...blank, email: "a@b.se" })).toBe("you");
  expect(stepToShow("confirm", entrySteps(event, blank), { ...blank, email: "a@b.se", firstName: "Ada" })).toBe("you");
  expect(
    stepAfter("you", entrySteps(event, blank), { ...blank, email: "a@b.se", firstName: "Ada", lastName: "Lovelace" }),
  ).toBe("class");
});

test("an event with typed numbers asks for the number first", () => {
  expect(entrySteps(typed, blank)).toEqual(["number", "you", "confirm"]);
  expect(entrySteps({ ...typed, hasClasses: true }, blank)).toEqual(["number", "you", "class", "confirm"]);
});

test("a claim skips class and division until the Api asks for each one", () => {
  const claim = { ...blank, number: 7, claim: true };
  const event = { ...typed, hasClasses: true, hasDivisions: true };

  expect(entrySteps(event, claim)).toEqual(["number", "you", "confirm"]);

  const askedClass = askedAfter(claim.asked, "ClassRequired");

  expect(entrySteps(event, { ...claim, asked: askedClass })).toEqual(["number", "you", "class", "confirm"]);

  const askedDivision = askedAfter(claim.asked, "DivisionRequired");
  const divisionSteps = entrySteps(event, { ...claim, asked: askedDivision });

  expect(divisionSteps).toEqual(["number", "you", "division", "confirm"]);
  expect(stepToShow("division", divisionSteps, { ...claim, email: "ada@example.com", asked: askedDivision })).toBe(
    "division",
  );

  const askedBoth = askedAfter(askedClass, "DivisionRequired");

  expect(entrySteps(event, { ...claim, asked: askedBoth })).toEqual(["number", "you", "class", "division", "confirm"]);
});

test("ReferenceRequired turns an assigned entry into a claim and hides unasked groups", () => {
  const asked = askedAfter(blank.asked, "ReferenceRequired");

  expect(isClaiming({ claim: false, asked })).toBe(true);
  expect(entrySteps(plain, { ...blank, asked })).toEqual(["you", "list-number", "confirm"]);
  expect(entrySteps(grouped, { ...blank, asked })).toEqual(["you", "list-number", "confirm"]);
  expect(entrySteps(grouped, { ...blank, asked: askedAfter(asked, "ClassRequired") })).toEqual([
    "you",
    "list-number",
    "class",
    "confirm",
  ]);
  expect(entrySteps(typed, { ...blank, asked })).toEqual(["number", "you", "confirm"]);
});

test("the Api asks by refusing; anything else changes nothing", () => {
  expect(askedAfter(blank.asked, "ClassRequired")).toEqual({ listNumber: false, class: true, division: false });
  expect(askedAfter(blank.asked, "DivisionRequired")).toEqual({ listNumber: false, class: false, division: true });
  expect(askedAfter(blank.asked, "ReferenceTaken")).toBe(blank.asked);
  expect(askedAfter(blank.asked, undefined)).toBe(blank.asked);
});

test("a guest's name and email answer who they are; a claim needs only the email", () => {
  const steps = entrySteps(plain, blank);

  expect(stepToShow("confirm", steps, { ...blank, email: "ada@example.com" })).toBe("you");
  expect(
    stepToShow("confirm", steps, { ...blank, firstName: " ", lastName: "Lovelace", email: "ada@example.com" }),
  ).toBe("you");
  // Both names: a first name alone doesn't answer it.
  expect(stepToShow("confirm", steps, { ...blank, firstName: "Ada", email: "ada@example.com" })).toBe("you");
  expect(
    stepToShow("confirm", steps, { ...blank, firstName: "Ada", lastName: "Lovelace", email: "ada@example.com" }),
  ).toBe("confirm");
  expect(stepToShow("confirm", steps, { ...blank, claim: true, email: "ada@example.com" })).toBe("confirm");
});

test("invalid email typos keep the guest on the you step and are never skipped", () => {
  const steps = entrySteps(grouped, blank);
  const named = { ...blank, firstName: "Anna", lastName: "Berg" };

  for (const typo of ["anna", "anna@", "anna@gmail", "anna@gmail,com", "anna @gmail.com"]) {
    expect(stepToShow("class", steps, { ...named, email: typo })).toBe("you");
    expect(stepToShow("confirm", steps, { ...named, email: typo, classId: "c1", divisionId: "d1" })).toBe("you");
    expect(stepToShow("confirm", steps, { ...blank, claim: true, email: typo })).toBe("you");
    expect(
      stepAfter("number", entrySteps({ ...grouped, typed: true }, blank), { ...named, number: 7, email: typo }),
    ).toBe("you");
  }
});

test("opening a step before its earlier ones are answered goes to the first one still open", () => {
  const steps = entrySteps(grouped, blank);
  const you = { ...blank, firstName: "Ada", lastName: "Lovelace", email: "ada@example.com" };

  expect(stepToShow("division", steps, blank)).toBe("you");
  expect(stepToShow("division", steps, you)).toBe("class");
  expect(stepToShow("division", steps, { ...you, classId: "c1" })).toBe("division");
  expect(stepToShow("confirm", steps, { ...you, classId: "c1", divisionId: "d1" })).toBe("confirm");
});

test("an answered step can be opened again to change it", () => {
  const steps = entrySteps(grouped, blank);

  const done = {
    ...blank,
    firstName: "Ada",
    lastName: "Lovelace",
    email: "ada@example.com",
    classId: "c1",
    divisionId: "d1",
  };

  expect(stepToShow("you", steps, done)).toBe("you");
  expect(stepToShow("class", steps, done)).toBe("class");
});

test("a step that doesn't apply, or isn't a step, goes to the first one still open", () => {
  expect(stepToShow("number", entrySteps(plain, blank), blank)).toBe("you");
  expect(stepToShow("you", entrySteps({ ...plain, guest: false }, blank), blank)).toBe("confirm");
  expect(stepToShow("nope", entrySteps(typed, blank), blank)).toBe("number");
});

test("the landing leads to the first step that applies", () => {
  expect(firstEntryStep(typed)).toBe("number");
  expect(firstEntryStep(grouped)).toBe("you");
  expect(firstEntryStep({ ...grouped, guest: false })).toBe("class");
  expect(firstEntryStep({ ...plain, guest: false })).toBe("confirm");
});

test("the steps go forward and back in order, and back from the first leaves the flow", () => {
  const steps = entrySteps(grouped, blank);

  expect(stepAfter("you", steps, blank)).toBe("class");
  expect(stepAfter("division", steps, blank)).toBe("confirm");
  expect(stepBefore("class", steps)).toBe("you");
  expect(stepBefore("you", steps)).toBe(null);
});

test("Continue skips steps already answered, back from an edit or with remembered details", () => {
  const steps = entrySteps({ ...grouped, typed: true }, blank);
  const remembered = { ...blank, number: 7, firstName: "Ada", lastName: "Lovelace", email: "ada@example.com" };

  expect(stepAfter("number", steps, remembered)).toBe("class");
  expect(stepAfter("class", steps, { ...remembered, classId: "c1", divisionId: "d1" })).toBe("confirm");
});

test("a refusal goes back to the step that caused it", () => {
  const steps = entrySteps({ ...grouped, typed: true }, blank);

  expect(refusalStep("ClassRequired", steps)).toBe("class");
  expect(refusalStep("DivisionRequired", steps)).toBe("division");
  expect(refusalStep("ReferenceTaken", steps)).toBe("number");
  expect(refusalStep("AlreadyRegistered", steps)).toBe("you");
  expect(refusalStep("RegistrationMismatch", steps)).toBe("you");
  expect(refusalStep("GuestDetailsRequired", steps)).toBe("you");
});

test("a refusal no step can fix, or whose step doesn't apply, stays on confirm", () => {
  const signedIn = entrySteps({ ...plain, guest: false }, blank);

  expect(refusalStep("RegistrationClosed", signedIn)).toBe("confirm");
  expect(refusalStep(undefined, signedIn)).toBe("confirm");
  expect(refusalStep("AlreadyRegistered", signedIn)).toBe("confirm");
});

test("ReferenceRequired adds the list number step and routes number refusals back to it", () => {
  const asked = askedAfter(blank.asked, "ReferenceRequired");
  const steps = entrySteps(plain, { ...blank, asked });

  expect(refusalStep("ReferenceRequired", steps)).toBe("list-number");
  expect(refusalStep("ReferenceTaken", steps)).toBe("list-number");
  expect(refusalStep("RegistrationMismatch", steps)).toBe("list-number");
});

test("the number sent is the typed one, or the list number once the Api asked for it", () => {
  const askedListNumber = { listNumber: true, class: false, division: false };

  expect(referenceToSend({ ...blank, listNumber: 9 })).toBe(null);
  expect(referenceToSend({ ...blank, listNumber: 9, asked: askedListNumber })).toBe(9);
  expect(referenceToSend({ ...blank, number: 7, listNumber: 9, asked: askedListNumber })).toBe(7);
});
