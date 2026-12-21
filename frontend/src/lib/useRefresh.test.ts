import { expect, it } from 'vitest';
import { REFRESH } from '@/lib/useRefresh';

// Every first key a query is kept under, read from the source (queryKey: ['x', … and
// branchQuery('x', …), so a typo or a renamed key in the table fails here.
const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.*'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const known = new Set(
  Object.values(sources).flatMap((code) =>
    [...code.matchAll(/(?:queryKey: \[|branchQuery\()'([a-z-]+)'/g)].map((m) => m[1]),
  ),
);

// What the server changes, read in backend/src: a walk-in holds its slot (not in the field-work
// queue, which lists field visits only); a no-show shows in the patient's record; a recalls run adds
// to the patient list's next recall.
it('reloads what each change moves on the server', () => {
  expect(REFRESH.walkIn).toEqual(['appointments', 'slots', 'patients']);
  expect(REFRESH.noShows).toEqual(['appointments', 'patients']);
  expect(REFRESH).not.toHaveProperty('recallRun');
});

it('refreshes only keys some query is kept under', () => {
  expect(known.size).toBeGreaterThan(10);
  for (const [group, keys] of Object.entries(REFRESH))
    for (const key of keys) expect(known, `${group}: ${key}`).toContain(key);
});
