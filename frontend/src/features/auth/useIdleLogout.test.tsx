import { act, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IDLE_MS, useIdleLogout } from '@/features/auth/useIdleLogout';
import { fakeUser, renderWithProviders } from '@/test/render';

function Probe() {
  useIdleLogout();
  return null;
}
const minutes = (n: number) => n * 60_000;

describe('useIdleLogout', () => {
  afterEach(() => vi.useRealTimers());

  it('signs staff out after 30 minutes without activity; activity starts the count again', () => {
    vi.useFakeTimers();
    const logout = vi.fn(async () => undefined);
    renderWithProviders(<Probe />, { user: fakeUser({ role: 'staff' }), auth: { logout } });
    act(() => vi.advanceTimersByTime(minutes(20)));
    fireEvent.pointerDown(window);
    act(() => vi.advanceTimersByTime(minutes(20)));
    expect(logout).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(IDLE_MS));
    expect(logout).toHaveBeenCalledOnce();
  });

  it('never signs a patient out', () => {
    vi.useFakeTimers();
    const logout = vi.fn(async () => undefined);
    renderWithProviders(<Probe />, { user: fakeUser({ role: 'patient' }), auth: { logout } });
    act(() => vi.advanceTimersByTime(minutes(90)));
    expect(logout).not.toHaveBeenCalled();
  });
});
