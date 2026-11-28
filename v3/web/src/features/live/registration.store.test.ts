import { expect, mock, test } from "bun:test";
import { registrationStore } from "./registration.store.ts";

const make = (termsAccepted = false) => {
  const store = registrationStore.createStore();
  store.trigger.termsChanged({ accepted: termsAccepted });

  return store;
};

const refused = new Error("The Api responded 400");

test("submitting without the terms sends nothing and points at them", () => {
  const store = make();
  const send = mock();
  const pointAtTerms = mock();

  store.trigger.submitted({ send, pointAtTerms });

  expect(send).not.toHaveBeenCalled();
  expect(pointAtTerms).toHaveBeenCalledTimes(1);
  expect(store.getSnapshot().context.termsMissed).toBe(true);
});

test("with the terms ticked, submitting sends that they were accepted", () => {
  const store = make(true);
  const send = mock();
  const pointAtTerms = mock();

  store.trigger.submitted({ send, pointAtTerms });

  expect(send).toHaveBeenCalledWith(true);
  expect(pointAtTerms).not.toHaveBeenCalled();
});

test("ticking the terms after missing them lets the next submit through", () => {
  const store = make();
  const send = mock();

  store.trigger.submitted({ send, pointAtTerms: mock() });
  store.trigger.termsChanged({ accepted: true });
  store.trigger.submitted({ send, pointAtTerms: mock() });

  expect(send).toHaveBeenCalledTimes(1);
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
