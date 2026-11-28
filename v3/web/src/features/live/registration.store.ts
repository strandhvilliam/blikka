import { createStoreLogic } from "@xstate/store";
import type { ErrorTag } from "@/api/client.ts";
import { type DetailsAsks, askedForNothing, asksAfter } from "./registration.logic.ts";

type Registration = {
  termsAccepted: boolean;
  termsMissed: boolean;
  typedName: string | undefined;
  typedEmail: string | undefined;
  classId: string | null;
  divisionId: string | null;
  listNumber: string;
  askedFor: DetailsAsks;
  failure: Error | null;
};

const initial: Registration = {
  termsAccepted: false,
  termsMissed: false,
  typedName: undefined,
  typedEmail: undefined,
  classId: null,
  divisionId: null,
  listNumber: "",
  askedFor: askedForNothing,
  failure: null,
};

export const registrationStore = createStoreLogic({
  context: initial,
  on: {
    termsChanged: (context, { accepted }: { accepted: boolean }) => ({ ...context, termsAccepted: accepted }),
    submitted: (
      context,
      { send, pointAtTerms }: { send: (acceptTerms: true) => void; pointAtTerms: () => void },
      enqueue,
    ) => {
      const accepted = context.termsAccepted;

      if (!accepted) {
        enqueue.effect(pointAtTerms);

        return { ...context, termsMissed: true };
      }

      enqueue.effect(() => send(accepted));

      return context;
    },
    nameChanged: (context, { name }: { name: string }) => ({ ...context, typedName: name, failure: null }),
    emailChanged: (context, { email }: { email: string }) => ({ ...context, typedEmail: email, failure: null }),
    listNumberChanged: (context, { listNumber }: { listNumber: string }) => ({ ...context, listNumber, failure: null }),
    classPicked: (context, { classId }: { classId: string }) => ({ ...context, classId, failure: null }),
    divisionPicked: (context, { divisionId }: { divisionId: string }) => ({ ...context, divisionId, failure: null }),
    numberChosen: (context) => ({ ...context, askedFor: askedForNothing, failure: null }),
    refused: (context, { failure, tag }: { failure: Error; tag: ErrorTag | undefined }) => ({
      ...context,
      askedFor: asksAfter(context.askedFor, tag),
      failure,
    }),
  },
});

export type RegistrationStore = ReturnType<typeof registrationStore.createStore>;
