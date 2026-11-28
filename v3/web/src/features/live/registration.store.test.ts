import { expect, mock, test } from "bun:test";
import { registrationStore } from "./registration.store.ts";

const make = (termsAccepted = false, saveTerms = mock()) => registrationStore.createStore({ termsAccepted, saveTerms });

const refused = new Error("The Api responded 400");

test("going on without the terms points at them instead, with Google or as a guest", () => {
  const store = make();
  const go = mock();
  const pointAtTerms = mock();

  store.trigger.proceeded({ go, pointAtTerms });

  expect(go).not.toHaveBeenCalled();
  expect(pointAtTerms).toHaveBeenCalledTimes(1);
  expect(store.getSnapshot().context.termsMissed).toBe(true);
});

test("terms accepted on an earlier visit, or before Google sign-in, let someone straight on", () => {
  const store = make(true);
  const go = mock();
  const pointAtTerms = mock();

  store.trigger.proceeded({ go, pointAtTerms });

  expect(go).toHaveBeenCalledTimes(1);
  expect(pointAtTerms).not.toHaveBeenCalled();
});

test("ticking the terms is kept, and saved for the server and the trip to Google", () => {
  const saveTerms = mock();
  const store = make(false, saveTerms);

  store.trigger.termsChanged({ accepted: true });
  expect(store.getSnapshot().context.termsAccepted).toBe(true);
  expect(saveTerms).toHaveBeenLastCalledWith(true);

  store.trigger.termsChanged({ accepted: false });
  expect(saveTerms).toHaveBeenLastCalledWith(false);
});

test("a refusal asks for what the Api said is missing, and is shown until something changes", () => {
  const store = make(true);

  store.trigger.refused({ failure: refused, tag: "ClassRequired" });
  expect(store.getSnapshot().context).toMatchObject({ askedFor: { groups: true, listNumber: false } });
  expect(store.getSnapshot().context.failure).toBe(refused);

  store.trigger.classPicked({ classId: "k1" });
  expect(store.getSnapshot().context).toMatchObject({ classId: "k1", failure: null, askedFor: { groups: true } });
});

test("another number starts over what the Api asked for, and keeps what was typed", () => {
  const store = make(true);

  store.trigger.emailChanged({ email: "ada@example.com" });
  store.trigger.refused({ failure: refused, tag: "ReferenceRequired" });
  store.trigger.numberChosen();

  expect(store.getSnapshot().context).toMatchObject({
    typedEmail: "ada@example.com",
    askedFor: { groups: false, listNumber: false },
    failure: null,
  });
});
