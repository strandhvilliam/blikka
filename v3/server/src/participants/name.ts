// One name split at its last space, as the first/last name migration backfilled it: no space makes it all the first
// name. "Anna Maria Berg" is Anna Maria and Berg.
// "First Last" for whatever shows one name: jury voters, round results.
export const fullName = (row: { firstName: string; lastName: string }) => `${row.firstName} ${row.lastName}`.trim();

export const splitName = (name: string) => {
  const trimmed = name.trim();
  const space = trimmed.lastIndexOf(" ");

  if (space < 0) {
    return { firstName: trimmed, lastName: "" };
  }

  return { firstName: trimmed.slice(0, space).trimEnd(), lastName: trimmed.slice(space + 1) };
};
