// One name split at its last space, as the server backfilled names when they were split in two: no space makes it all
// the first name.
export const splitName = (name: string) => {
  const trimmed = name.trim();
  const space = trimmed.lastIndexOf(" ");

  if (space < 0) {
    return { first_name: trimmed, last_name: "" };
  }

  return { first_name: trimmed.slice(0, space).trimEnd(), last_name: trimmed.slice(space + 1) };
};

// "First Last", where one name is shown.
export const fullName = (person: { first_name: string; last_name: string }) =>
  `${person.first_name} ${person.last_name}`.trim();
