import { expect, it } from 'vitest';
import { readDeviceToken, saveDeviceToken } from '@/features/auth/savedLogin';

it('keeps one remembered device per sign-in name, however the phone or email is typed', () => {
  saveDeviceToken('0917 555 0101', 'dev-phone');
  saveDeviceToken(' Staff@Ocula.test', 'dev-email');
  expect(readDeviceToken('+639175550101')).toBe('dev-phone');
  expect(readDeviceToken('staff@ocula.test')).toBe('dev-email');
  expect(readDeviceToken('doctor@ocula.test')).toBeUndefined();
});
