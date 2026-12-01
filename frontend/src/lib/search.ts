// True when every word typed appears somewhere in the given parts (case does not matter). Spaces
// and dashes inside numbers do not matter either: "09175550101" finds "0917 555 0101".
export const matchesSearch = (query: string, ...parts: string[]): boolean => {
  const haystack = parts.join(' ').toLowerCase();
  const compact = haystack.replace(/[\s-]/g, '');
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word) || compact.includes(word.replace(/-/g, '')));
};
