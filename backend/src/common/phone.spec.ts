import { normalizePhone, phoneSearchDigits } from './phone.js';

describe('normalizePhone', () => {
  it.each([
    '09171234567',
    '9171234567',
    '+639171234567',
    '0917 123 4567',
    '+63 917-123-4567',
    '639171234567',
    '63 917 123 4567',
    '(0917) 123.4567',
  ])('turns %s into +639171234567', (input) => {
    expect(normalizePhone(input)).toBe('+639171234567');
  });

  it.each([
    '',
    '12345',
    '08171234567',
    '+6391712345678',
    '6391712345678',
    'juan@example.com',
  ])('rejects %s', (input) => {
    expect(normalizePhone(input)).toBeNull();
  });
});

describe('phoneSearchDigits', () => {
  it.each([
    ['0917 123', '917123'],
    ['+63917', '917'],
    ['639171234567', '9171234567'],
    ['(0917) 123-4567', '9171234567'],
    ['4567', '4567'],
  ])('%s → %s', (input, digits) => {
    expect(phoneSearchDigits(input)).toBe(digits);
  });

  it.each(['rosa', '12', 'P-000002', 'maria@example.com', '0'])(
    'not a phone: %s',
    (input) => {
      expect(phoneSearchDigits(input)).toBeNull();
    },
  );
});
