export type Changes = Record<string, { from: unknown; to: unknown }>;

/** What an edit changed, for the audit log: { field: { from, to } }. Same values are left out. */
export function changesOf<T extends object>(
  before: T,
  after: T,
  fields: readonly (keyof T & string)[],
): Changes {
  const out: Changes = {};
  for (const f of fields) {
    if (before[f] !== after[f]) out[f] = { from: before[f], to: after[f] };
  }
  return out;
}
