// A row of the list: key is its React key and stays the same when a new row is saved and gets its id.
export type NameRow = { key: string; id: string | null; name: string };

// Saves a list of names over what's already there, one call at a time so the first failure stops the rest: what's
// no longer listed is removed, then each row in order is created, or updated when it differs. A row's place is 1
// for the first.
export async function syncRows<Existing extends { id: string }, Removed, Updated>(
  existing: ReadonlyArray<Existing>,
  kept: ReadonlyArray<NameRow>,
  actions: {
    remove: (id: string) => Promise<Removed>;
    create: (row: NameRow, name: string, place: number) => Promise<void>;
    differs: (before: Existing | undefined, name: string, place: number) => boolean;
    update: (id: string, name: string, place: number) => Promise<Updated>;
  },
) {
  for (const entry of existing) {
    if (!kept.some((row) => row.id === entry.id)) {
      await actions.remove(entry.id);
    }
  }

  for (const [index, row] of kept.entries()) {
    const place = index + 1;
    const name = row.name.trim();

    if (row.id === null) {
      await actions.create(row, name, place);
      continue;
    }

    const id = row.id;

    if (
      actions.differs(
        existing.find((entry) => entry.id === id),
        name,
        place,
      )
    ) {
      await actions.update(id, name, place);
    }
  }
}
