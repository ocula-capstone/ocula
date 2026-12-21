import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NotFoundPage } from '@/features/home/NotFoundPage';
import { fakeUser, renderWithProviders } from '@/test/render';

describe('NotFoundPage', () => {
  it('says the page was not found and links to the public home when signed out', () => {
    renderWithProviders(<NotFoundPage />, { route: '/nowhere' });
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to home' })).toHaveAttribute('href', '/');
  });

  it("links to the signed-in user's home", () => {
    renderWithProviders(<NotFoundPage />, {
      user: fakeUser({ role: 'optometrist' }),
      route: '/doctor/nowhere',
    });
    expect(screen.getByRole('link', { name: 'Go to home' })).toHaveAttribute('href', '/doctor');
  });
});
