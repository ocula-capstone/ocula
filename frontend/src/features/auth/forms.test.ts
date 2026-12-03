import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NETWORK_ERROR, UNEXPECTED_ERROR } from '@/api/client';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  handleSubmitError,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from '@/features/auth/forms';

type Field = 'email' | 'password';
const setError = vi.fn();
const setFormError = vi.fn();
const fields = ['email', 'password'] as const;

const run = (err: unknown, byCode?: Record<string, string | readonly [Field, string]>) =>
  handleSubmitError<Record<Field, string>>(err, { setError, setFormError, fields, byCode });

beforeEach(() => vi.clearAllMocks());

describe('handleSubmitError', () => {
  it('shows the offline message when the server could not be reached', () => {
    run(new ApiError(0, 'network_error', NETWORK_ERROR));
    expect(setFormError).toHaveBeenCalledWith(NETWORK_ERROR);
  });

  it('does not blame the connection for an error that is not from the API (a bug)', () => {
    run(new TypeError("Cannot read properties of undefined (reading 'name')"));
    expect(setFormError).toHaveBeenCalledWith(UNEXPECTED_ERROR);
  });

  it('puts each server field error under its field and focuses the first', () => {
    run(new ApiError(422, 'validation_failed', 'Check', { email: 'Bad email', password: 'Short' }));
    expect(setError).toHaveBeenNthCalledWith(
      1,
      'email',
      { message: 'Bad email' },
      { shouldFocus: true },
    );
    expect(setError).toHaveBeenNthCalledWith(
      2,
      'password',
      { message: 'Short' },
      { shouldFocus: false },
    );
    expect(setFormError).not.toHaveBeenCalled();
  });

  it('shows the real messages at the top when the field is not in this form', () => {
    run(
      new ApiError(422, 'validation_failed', 'Please check the highlighted fields.', {
        birthDate: 'Enter a date in the past.',
      }),
    );
    expect(setFormError).toHaveBeenCalledWith('Enter a date in the past.');
    expect(setError).not.toHaveBeenCalled();
  });

  it('tells the user how long to wait after too many attempts', () => {
    run(new ApiError(429, 'too_many_attempts', 'x', undefined, 900));
    expect(setFormError).toHaveBeenLastCalledWith('Too many attempts. Try again in 15 minutes.');
    run(new ApiError(429, 'too_many_attempts', 'x', undefined, 61));
    expect(setFormError).toHaveBeenLastCalledWith('Too many attempts. Try again in 2 minutes.');
    run(new ApiError(429, 'too_many_attempts', 'x', undefined, 30));
    expect(setFormError).toHaveBeenLastCalledWith('Too many attempts. Try again in 1 minute.');
    run(new ApiError(429, 'too_many_attempts', 'x'));
    expect(setFormError).toHaveBeenLastCalledWith(
      'Too many attempts. Please wait a moment and try again.',
    );
  });

  it('uses the form’s own table: a string is a form message, a pair goes under a field', () => {
    const table = { bad_login: 'Wrong details.', email_taken: ['email', 'Already used'] } as const;
    run(new ApiError(401, 'bad_login', 'x'), table);
    expect(setFormError).toHaveBeenCalledWith('Wrong details.');
    run(new ApiError(409, 'email_taken', 'x'), table);
    expect(setError).toHaveBeenCalledWith(
      'email',
      { message: 'Already used' },
      { shouldFocus: true },
    );
  });

  it('keeps a message for a field this form lacks, next to the ones it shows', () => {
    run(
      new ApiError(422, 'validation_failed', 'Please check the highlighted fields.', {
        email: 'Bad email',
        birthDate: 'Enter a date in the past.',
      }),
    );
    expect(setError).toHaveBeenCalledWith('email', { message: 'Bad email' }, { shouldFocus: true });
    expect(setFormError).toHaveBeenCalledWith('Enter a date in the past.');
  });

  it('shows the server message for any other code', () => {
    run(new ApiError(403, 'account_disabled', 'This account has been disabled.'));
    expect(setFormError).toHaveBeenCalledWith('This account has been disabled.');
  });
});

// The paths of the fields that failed, e.g. ['phone', 'birthDate'].
const failedFields = (result: { error?: { issues: { path: PropertyKey[] }[] } }) =>
  result.error?.issues.map((issue) => String(issue.path[0])) ?? [];

const validRegister = {
  fullName: 'Maria Santos',
  email: 'maria@example.com',
  phone: '917 123 4567',
  birthDate: '05/21/1990',
  password: 'password123',
  confirmPassword: 'password123',
};

describe('registerSchema', () => {
  it('turns what was typed into what the API takes', () => {
    const result = registerSchema.parse(validRegister);
    expect(result.phone).toBe('+639171234567');
    expect(result.birthDate).toBe('1990-05-21');
  });

  it('accepts a phone typed with the 0 or +63 prefix', () => {
    for (const phone of ['09171234567', '+63 917-123-4567']) {
      expect(registerSchema.parse({ ...validRegister, phone }).phone).toBe('+639171234567');
    }
  });

  it('refuses a phone that is not a mobile number', () => {
    expect(failedFields(registerSchema.safeParse({ ...validRegister, phone: '12345' }))).toEqual([
      'phone',
    ]);
  });

  it('refuses a date of birth that is empty, impossible or in the future', () => {
    for (const birthDate of ['', '13/45/1990', '02/30/1990', '01/01/2999']) {
      expect(failedFields(registerSchema.safeParse({ ...validRegister, birthDate }))).toEqual([
        'birthDate',
      ]);
    }
  });

  it('refuses a short password and a confirmation that does not match', () => {
    const short = { ...validRegister, password: 'short', confirmPassword: 'short' };
    expect(failedFields(registerSchema.safeParse(short))).toEqual(['password']);
    const mismatch = { ...validRegister, confirmPassword: 'different123' };
    expect(failedFields(registerSchema.safeParse(mismatch))).toEqual(['confirmPassword']);
  });

  it('refuses a bad email and a too-short name', () => {
    const result = registerSchema.safeParse({ ...validRegister, email: 'nope', fullName: 'M' });
    expect(failedFields(result).sort()).toEqual(['email', 'fullName']);
  });
});

describe('loginSchema', () => {
  it('trims the email or phone and needs both boxes filled', () => {
    expect(loginSchema.parse({ identifier: '  0917 123 4567 ', password: 'x' }).identifier).toBe(
      '0917 123 4567',
    );
    expect(failedFields(loginSchema.safeParse({ identifier: '   ', password: '' })).sort()).toEqual(
      ['identifier', 'password'],
    );
  });
});

describe('password schemas', () => {
  it('forgot password needs a real email', () => {
    expect(forgotPasswordSchema.safeParse({ email: 'a@b.co' }).success).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: 'nope' }).success).toBe(false);
  });

  it('reset and change need 8 characters and a matching confirmation', () => {
    const reset = { newPassword: 'password123', confirmPassword: 'password123' };
    expect(resetPasswordSchema.safeParse(reset).success).toBe(true);
    expect(failedFields(resetPasswordSchema.safeParse({ ...reset, confirmPassword: 'x' }))).toEqual(
      ['confirmPassword'],
    );
    const change = { currentPassword: 'old', ...reset };
    expect(changePasswordSchema.safeParse(change).success).toBe(true);
    expect(
      failedFields(changePasswordSchema.safeParse({ ...change, currentPassword: '' })),
    ).toEqual(['currentPassword']);
  });
});

describe('email fields', () => {
  it('accept an address with a trailing space from a phone keyboard, and send it trimmed', () => {
    const r = forgotPasswordSchema.safeParse({ email: 'ana@example.com ' });
    expect(r.success && r.data.email).toBe('ana@example.com');
  });

  it('still reject something that is not an address', () => {
    expect(forgotPasswordSchema.safeParse({ email: 'ana@' }).success).toBe(false);
  });
});
