export const sameIds = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean =>
  a.length === b.length && a.every((id, index) => id === b[index]);

export const reorderItems = (items: ReadonlyArray<string>, from: number, to: number): Array<string> => {
  if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) {
    return [...items];
  }

  const next = [...items];
  const [moved] = next.splice(from, 1);

  if (moved !== undefined) {
    next.splice(to, 0, moved);
  }

  return next;
};

// Keeps the optimistic order visible after PATCH succeeds until TopicsQuery delivers the new server order.
export const resolveTopicOrder = (
  serverIds: ReadonlyArray<string>,
  moved: ReadonlyArray<string> | null,
  movedFrom: ReadonlyArray<string> | null,
  pendingMoves: number,
): Array<string> => {
  if (moved === null) {
    return [...serverIds];
  }

  if (pendingMoves === 0 && (movedFrom === null || !sameIds(serverIds, movedFrom))) {
    return [...serverIds];
  }

  const live = new Set(serverIds);
  const kept = moved.filter((id) => live.has(id));
  const seen = new Set(kept);

  for (const id of serverIds) {
    if (!seen.has(id)) {
      kept.push(id);
    }
  }

  return kept;
};

// Resting top edge of the dragged card for each candidate slot 0..n-1, accounting for variable item heights.
export const slotTops = (
  heights: ReadonlyArray<number>,
  gap: number,
  fromIndex: number,
  listTop: number,
): Array<number> => {
  const tops: Array<number> = [listTop];
  let cursor = listTop;

  for (let index = 0; index < heights.length; index++) {
    if (index === fromIndex) {
      continue;
    }

    cursor += (heights[index] ?? 0) + gap;
    tops.push(cursor);
  }

  return tops;
};

// Monotonic midpoint selection across candidate slots; naturally clamps to 0 at top and n-1 at bottom.
export const targetIndexForDrag = (dragTop: number, slots: ReadonlyArray<number>): number => {
  if (slots.length <= 1) {
    return 0;
  }

  let index = 0;

  while (index < slots.length - 1) {
    const current = slots[index] ?? 0;
    const next = slots[index + 1] ?? current;
    const midpoint = (current + next) / 2;

    if (dragTop < midpoint) {
      break;
    }

    index += 1;
  }

  return index;
};

// Exact vertical displacement (in px) for every item while moving fromIndex -> toIndex.
export const siblingShifts = (
  heights: ReadonlyArray<number>,
  gap: number,
  fromIndex: number,
  toIndex: number,
): Array<number> => {
  const stride = (heights[fromIndex] ?? 0) + gap;

  return heights.map((_, index) => {
    if (index === fromIndex || fromIndex === toIndex) {
      return 0;
    }

    if (toIndex > fromIndex && index > fromIndex && index <= toIndex) {
      return -stride;
    }

    if (toIndex < fromIndex && index >= toIndex && index < fromIndex) {
      return stride;
    }

    return 0;
  });
};

// Asymptotic resistance beyond a boundary so dragging past the list edge or sideways feels physical.
export const rubberBand = (distance: number, limit: number): number => {
  if (distance === 0 || limit <= 0) {
    return 0;
  }

  const sign = distance < 0 ? -1 : 1;
  const abs = Math.abs(distance);

  return sign * ((abs * limit) / (abs + limit * 2));
};

// 1-based visual position badge shown on row `index` while `from` is targeting `to`.
export const visualSlot = (index: number, from: number, to: number): number => {
  if (from === to) {
    return index + 1;
  }

  if (index === from) {
    return to + 1;
  }

  if (to > from && index > from && index <= to) {
    return index;
  }

  if (to < from && index >= to && index < from) {
    return index + 2;
  }

  return index + 1;
};

export const keyboardStep = (to: number, count: number, key: string): number | undefined => {
  if (count <= 0) {
    return undefined;
  }

  const last = count - 1;

  switch (key) {
    case "ArrowUp":
      return Math.max(0, to - 1);
    case "ArrowDown":
      return Math.min(last, to + 1);
    case "Home":
      return 0;
    case "End":
      return last;
    default:
      return undefined;
  }
};
