export const syncField = <T>(current: T, synced: T, nextServer: T): readonly [value: T, synced: T] =>
  Object.is(current, synced) ? [nextServer, nextServer] : [current, nextServer];
