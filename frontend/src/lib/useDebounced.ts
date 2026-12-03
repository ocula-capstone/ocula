import { useEffect, useState } from 'react';

// `value`, passed on only once it has stopped changing for `ms` (e.g. a search box being typed in),
// so a server search runs once per pause instead of once per key.
export function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
