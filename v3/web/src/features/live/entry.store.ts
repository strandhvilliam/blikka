import { createStore } from "@xstate/store";
import { createJSONStorage, persist } from "@xstate/store/persist";
import type { ErrorTag } from "@/api/client.ts";
import { store } from "@/lib/storage.ts";
import { type EntryAnswers, askedAfter } from "./entry.logic.ts";

type Entry = {
  number: number | null;
  claim: boolean;
  // undefined until typed: the name and email remembered from an earlier registration fill in until then.
  typedFirstName: string | undefined;
  typedLastName: string | undefined;
  // One name, as answers saved in this tab before first and last names were asked for apart. Split when read.
  typedName?: string | undefined;
  typedEmail: string | undefined;
  listNumber: string;
  classId: string | null;
  divisionId: string | null;
  asked: EntryAnswers["asked"];
  termsAccepted: boolean;
  termsMissed: boolean;
  // The Api's last refusal, shown on the step it routes to until an answer changes. "failed": no tag to go by.
  refused: ErrorTag | "failed" | null;
};

const initial: Entry = {
  number: null,
  claim: false,
  typedFirstName: undefined,
  typedLastName: undefined,
  typedEmail: undefined,
  listNumber: "",
  classId: null,
  divisionId: null,
  asked: { listNumber: false, groups: false },
  termsAccepted: false,
  termsMissed: false,
  refused: null,
};

const storageKey = (competitionId: string) => `blikka:entry:${competitionId}`;

// Forgets the answers, so entering again starts from the first step.
export const forgetEntry = (competitionId: string) => store("session", storageKey(competitionId), null);

// The answers live for the tab, per event, so a reload or the round trip through Google sign-in keeps them.
export const createEntryStore = (competitionId: string) =>
  createStore({
    context: initial,
    on: {
      // Another number starts over what the Api asked for.
      numberChosen: (context, { number, claim }: { number: number; claim: boolean }) => ({
        ...context,
        number,
        claim,
        asked: initial.asked,
        refused: null,
      }),
      firstNameChanged: (context, { name }: { name: string }) => ({ ...context, typedFirstName: name, refused: null }),
      lastNameChanged: (context, { name }: { name: string }) => ({ ...context, typedLastName: name, refused: null }),
      emailChanged: (context, { email }: { email: string }) => ({ ...context, typedEmail: email, refused: null }),
      listNumberChanged: (context, { listNumber }: { listNumber: string }) => ({
        ...context,
        listNumber,
        refused: null,
      }),
      classPicked: (context, { classId }: { classId: string }) => ({ ...context, classId, refused: null }),
      divisionPicked: (context, { divisionId }: { divisionId: string }) => ({ ...context, divisionId, refused: null }),
      termsChanged: (context, { accepted }: { accepted: boolean }) => ({ ...context, termsAccepted: accepted }),
      termsMissed: (context) => ({ ...context, termsMissed: true }),
      refused: (context, { tag }: { tag: ErrorTag | undefined }) => ({
        ...context,
        asked: askedAfter(context.asked, tag),
        refused: tag ?? "failed",
      }),
      refusalCleared: (context) => ({ ...context, refused: null }),
    },
  }).with(
    persist({
      name: storageKey(competitionId),
      storage: createJSONStorage(() => sessionStorage),
      pick: ({ refused: _refused, termsMissed: _termsMissed, ...answers }) => answers,
    }),
  );

export type EntryStore = ReturnType<typeof createEntryStore>;
