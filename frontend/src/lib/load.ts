// Where a list's data stands, as the data hooks give it.
export type LoadState = { isLoading: boolean; error: unknown; retry: () => void };

// The data is in: neither loading nor failed, so counts made from it are facts.
export const loaded = (q: { isLoading: boolean; error: unknown }) => !q.isLoading && !q.error;

// One query's LoadState.
export const loadOf = (q: { isPending: boolean; error: unknown; refetch: () => unknown }) => ({
  isLoading: q.isPending,
  error: q.error,
  retry: () => void q.refetch(),
});

// Several loads shown as one: any error wins (a part that failed must not read as empty), any
// load still going means loading, and Try again retries them all.
export const mergeLoads = (...loads: LoadState[]): LoadState => ({
  isLoading: loads.some((l) => l.isLoading),
  error: loads.find((l) => l.error)?.error ?? null,
  retry: () => loads.forEach((l) => l.retry()),
});
