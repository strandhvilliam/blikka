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

// First and last initial for multi-word names ("Anders Andersson" -> "AA"), or the first character
// for a single-word name or email-only account.
export function userInitials(user: { readonly name: string; readonly email: string }): string {
  const trimmedName = user.name.trim();
  const hasName = trimmedName.length > 0 && trimmedName !== user.email;

  if (!hasName) {
    const first = Array.from(user.email.trim())[0] ?? "";

    return first.toUpperCase();
  }

  const parts = trimmedName.split(/\s+/);
  const first = Array.from(parts[0] ?? "")[0] ?? "";

  if (parts.length === 1) {
    return first.toUpperCase();
  }

  const last = Array.from(parts[parts.length - 1] ?? "")[0] ?? "";

  return `${first}${last}`.toUpperCase();
}
