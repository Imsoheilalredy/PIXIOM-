export interface HistoryStack<T> {
  readonly entries: readonly string[];
  readonly index: number;
  readonly maxEntries: number;
}

export function createHistoryStack<T>(initial: T, maxEntries = 50): HistoryStack<T> {
  return {
    entries: [JSON.stringify(initial)],
    index: 0,
    maxEntries,
  };
}

export function pushHistorySnapshot<T>(
  history: HistoryStack<T>,
  nextState: T
): HistoryStack<T> {
  const serialized = JSON.stringify(nextState);
  if (history.entries[history.index] === serialized) {
    return history;
  }
  const truncated = history.entries.slice(0, history.index + 1);
  truncated.push(serialized);
  if (truncated.length > history.maxEntries) {
    truncated.shift();
  }
  return {
    entries: truncated,
    index: truncated.length - 1,
    maxEntries: history.maxEntries,
  };
}

export function undoHistorySnapshot<T>(
  history: HistoryStack<T>
): { history: HistoryStack<T>; state: T | null } {
  if (history.index <= 0) {
    return { history, state: null };
  }
  const nextIndex = history.index - 1;
  return {
    history: { ...history, index: nextIndex },
    state: JSON.parse(history.entries[nextIndex]) as T,
  };
}

export function redoHistorySnapshot<T>(
  history: HistoryStack<T>
): { history: HistoryStack<T>; state: T | null } {
  if (history.index >= history.entries.length - 1) {
    return { history, state: null };
  }
  const nextIndex = history.index + 1;
  return {
    history: { ...history, index: nextIndex },
    state: JSON.parse(history.entries[nextIndex]) as T,
  };
}
