import { expect, mock, test } from "bun:test";
import { registrationStore } from "./registration.store.ts";

const make = (termsAccepted = false) => {
  const store = registrationStore.createStore();
  store.trigger.termsChanged({ accepted: termsAccepted });

  return store;
};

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

test("with the terms ticked, someone goes on", () => {
  const store = make(true);
  const go = mock();
  const pointAtTerms = mock();

  store.trigger.proceeded({ go, pointAtTerms });

  expect(go).toHaveBeenCalledTimes(1);
  expect(pointAtTerms).not.toHaveBeenCalled();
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
