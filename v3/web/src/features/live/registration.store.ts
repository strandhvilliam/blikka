import { createStoreLogic } from "@xstate/store";
import type { ErrorTag } from "@/api/client.ts";
import { type DetailsAsks, askedForNothing, asksAfter } from "./registration.logic.ts";

type Registration = {
  saveTerms: (accepted: boolean) => void;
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

export const registrationStore = createStoreLogic({
  context: ({ termsAccepted, saveTerms }: Pick<Registration, "termsAccepted" | "saveTerms">): Registration => ({
    saveTerms,
    termsAccepted,
    termsMissed: false,
    typedName: undefined,
    typedEmail: undefined,
    classId: null,
    divisionId: null,
    listNumber: "",
    askedFor: askedForNothing,
    failure: null,
  }),
  on: {
    termsChanged: (context, { accepted }: { accepted: boolean }, enqueue) => {
      enqueue.effect(() => context.saveTerms(accepted));

      return { ...context, termsAccepted: accepted };
    },
    proceeded: (context, { go, pointAtTerms }: { go: () => void; pointAtTerms: () => void }, enqueue) => {
      if (!context.termsAccepted) {
        enqueue.effect(pointAtTerms);

        return { ...context, termsMissed: true };
      }

      enqueue.effect(go);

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
