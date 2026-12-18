import type { ParticipantSearch } from "@/api/participants.ts";
import { participantStates } from "./participantState.ts";

export const sortKeys = ["reference", "name", "topics", "last_submitted_at"] as const;

export type SortKey = (typeof sortKeys)[number];

const sortings = sortKeys.flatMap((key) => [key, `-${key}`] as const);
const statuses = participantStates.map((state) => state.value);
const validationStatuses = ["none", "passed", "unverified", "flagged"] as const;

// What the router hands over for a value in the URL: it has read ?query=42 as a number and ?query=true as a boolean.
type SearchValue = string | number | boolean | null | undefined;

// Every value is read back as text, so a participant number typed in the search stays what was typed.
const text = (value: SearchValue) => {
  if (value === null || value === undefined) {
    return undefined;
  }

  const read = String(value);

  return read === "" ? undefined : read;
};

const oneOf = <T extends string>(values: ReadonlyArray<T>, value: string | undefined) =>
  values.find((entry) => entry === value);

// The list's page, search, filters and sort, as the URL holds them. Anything the Api wouldn't take is dropped, and
// so is what the list shows anyway (page 1), so the same list always has the same URL and the same cache key.
export const parseParticipantSearch = (search: Readonly<Record<string, SearchValue>>): ParticipantSearch => {
  const page = Number(search.page);
  const query = text(search.query);
  const status = oneOf(statuses, text(search.status));
  const validationStatus = oneOf(validationStatuses, text(search.validation_status));
  const classId = text(search.class_id);
  const divisionId = text(search.division_id);
  const sorting = oneOf(sortings, text(search.sorting));

  return {
    ...(Number.isInteger(page) && page > 1 && { page }),
    ...(query && { query }),
    ...(status && { status }),
    ...(validationStatus && { validation_status: validationStatus }),
    ...(classId && { class_id: classId }),
    ...(divisionId && { division_id: divisionId }),
    ...(sorting && { sorting }),
  };
};
