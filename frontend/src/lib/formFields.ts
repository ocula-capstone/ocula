import { z } from 'zod';

// An optional text box: an empty box clears the field (null); anything typed is trimmed and kept
// to the server's limit.
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer`)
    .transform((v) => v || null);
