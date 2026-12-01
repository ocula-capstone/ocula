const PH_MOBILE = /^(?:\+63|0)?9\d{9}$/;

// A Philippine mobile number in its one standard form, +639XXXXXXXXX, or null when it is not one.
// Accepts a +63 or 0 prefix (or none) and spaces or dashes.
export function normalizePhone(value: unknown): string | null {
  const digits = (typeof value === 'string' ? value : '').replace(/[\s-]/g, '');
  return PH_MOBILE.test(digits) ? `+63${digits.slice(-10)}` : null;
}

// "+639175550101" -> "0917 555 0101", the way the desk reads a number. Anything else is left as is.
export function formatPhone(value: string): string {
  const normal = normalizePhone(value);
  if (!normal) return value;
  const d = `0${normal.slice(3)}`;
  return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
}
