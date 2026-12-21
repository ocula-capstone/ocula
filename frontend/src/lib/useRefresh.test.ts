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

it('refreshes only keys some query is kept under', () => {
  expect(known.size).toBeGreaterThan(10);
  for (const [group, keys] of Object.entries(REFRESH))
    for (const key of keys) expect(known, `${group}: ${key}`).toContain(key);
});
