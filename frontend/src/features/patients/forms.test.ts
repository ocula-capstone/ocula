import { describe, expect, it } from 'vitest';
import { detailsSchema, loginSchema } from '@/features/patients/forms';

const filled = {
  fullName: '  Ana Reyes ',
  phone: '0917 555 0001',
  birthDate: '1992-03-12',
  sex: 'female',
  address: '',
  occupation: ' Teacher ',
  companyName: '',
  notes: '',
} as const;

describe('detailsSchema', () => {
  it('sends what the server takes: trimmed text, +63 phone, and null for an emptied box', () => {
    expect(detailsSchema.parse(filled)).toEqual({
      fullName: 'Ana Reyes',
      phone: '+639175550001',
      birthDate: '1992-03-12',
      sex: 'female',
      address: null,
      occupation: 'Teacher',
      companyName: null,
      notes: null,
    });
    expect(detailsSchema.parse({ ...filled, phone: '', birthDate: '', sex: '' })).toMatchObject({
      phone: null,
      birthDate: null,
      sex: null,
    });
  });

  it('refuses a missing name, a bad phone and a birth date not in the past', () => {
    const result = detailsSchema.safeParse({
      ...filled,
      fullName: ' ',
      phone: '12345',
      birthDate: '2999-01-01',
    });
    expect(result.error?.issues.map((i) => i.path[0])).toEqual(['fullName', 'phone', 'birthDate']);
  });
});

describe('loginSchema', () => {
  it('needs a phone; the email is optional and lower-cased', () => {
    expect(loginSchema.parse({ phone: '09175550001', email: '' })).toEqual({
      phone: '+639175550001',
      email: undefined,
    });
    expect(loginSchema.parse({ phone: '09175550001', email: ' Ana@Mail.com ' }).email).toBe(
      'ana@mail.com',
    );
    expect(loginSchema.safeParse({ phone: '', email: '' }).success).toBe(false);
  });
});
