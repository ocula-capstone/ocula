import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';

/** Drops spaces, dashes, dots and brackets: "(0917) 123-4567" → "09171234567". */
const stripPhone = (input: string) => input.replace(/[\s\-().]/g, '');

/**
 * Philippine mobile numbers in one format: +639XXXXXXXXX.
 * Accepts 09171234567, 9171234567, 639171234567 and +639171234567,
 * with spaces, dashes, dots or brackets. Returns null for anything else.
 */
export function normalizePhone(input: string): string | null {
  const match = /^(?:\+?63|0)?(9\d{9})$/.exec(stripPhone(input));
  return match ? `+63${match[1]}` : null;
}

/**
 * For phone search: the digits after +63 / 0 ("0917 123" → "917123"), which match
 * inside the stored +639… number. Null when the text doesn't look like a phone number.
 */
export function phoneSearchDigits(input: string): string | null {
  const digits = stripPhone(input.trim());
  if (!/^\+?\d{3,}$/.test(digits)) return null;
  return digits.replace(/^\+?63/, '').replace(/^0/, '') || null;
}

export const PHONE_MESSAGE = 'Enter a mobile number like 0917 123 4567.';

/** DTO field: normalizes the number, then checks it. */
export function IsPhMobile() {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string'
        ? (normalizePhone(value) ?? value.trim())
        : value,
    ),
    Matches(/^\+639\d{9}$/, { message: PHONE_MESSAGE }),
  );
}
