/** "  Acme   Corp " → "Acme Corp": the name as shown. */
export const cleanCompanyName = (name: string) =>
  name.trim().replace(/\s+/g, ' ');

/**
 * The duplicate-check key: lower case, anything but letters and digits becomes one space.
 * "ACME Corp." and "acme corp" share a key. The migration uses the same rule in SQL.
 */
export const companyKey = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
