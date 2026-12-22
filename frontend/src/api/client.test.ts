import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  api,
  ApiError,
  apiUrl,
  errorMessage,
  NETWORK_ERROR,
  NO_ACCESS,
  UNEXPECTED_ERROR,
} from '@/api/client';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('api', () => {
  it('turns a request that never reached the server into a network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const error = await api('/branches').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, code: 'network_error', message: NETWORK_ERROR });
  });

  it('says something went wrong, try again, when an error reply has no message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('oops', { status: 502 })));
    const error = await api('/branches').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 502, code: 'unknown_error', message: UNEXPECTED_ERROR });
  });
});

describe('apiUrl', () => {
  it('uses VITE_API_URL when it is set', () => {
    vi.stubEnv('VITE_API_URL', 'https://api.test');
    expect(apiUrl('/branches')).toBe('https://api.test/api/branches');
  });

  it('ignores a trailing slash', () => {
    vi.stubEnv('VITE_API_URL', 'https://api.test/');
    expect(apiUrl('/branches')).toBe('https://api.test/api/branches');
  });

  it('does not double the /api when the env value already ends in it', () => {
    vi.stubEnv('VITE_API_URL', 'https://api.test/api');
    expect(apiUrl('/branches')).toBe('https://api.test/api/branches');
  });

  it('falls back to the same origin when it is empty', () => {
    vi.stubEnv('VITE_API_URL', '');
    expect(apiUrl('/branches')).toBe('/api/branches');
  });

  it('stays on the same origin while the fake server is on, so a missed request never signs out', () => {
    vi.stubEnv('VITE_API_URL', 'https://api.test');
    vi.stubEnv('VITE_USE_MOCKS', 'true');
    expect(apiUrl('/branches')).toBe('/api/branches');
  });
});

describe('errorMessage', () => {
  it('says no access for forbidden, the server message for other answers, offline for none', () => {
    expect(errorMessage(new ApiError(403, 'forbidden', 'You do not have access.'))).toBe(NO_ACCESS);
    // Another 403 carries its own reason.
    expect(errorMessage(new ApiError(403, 'booking_disabled', 'Online booking is closed.'))).toBe(
      'Online booking is closed.',
    );
    expect(errorMessage(new ApiError(409, 'slot_taken', 'That time is taken.'))).toBe(
      'That time is taken.',
    );
    expect(errorMessage(null)).toBe(NETWORK_ERROR);
    expect(errorMessage(new TypeError('x is undefined'))).toBe(UNEXPECTED_ERROR);
  });
});
