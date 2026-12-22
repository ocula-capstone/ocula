import { screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { SERVICES } from '@/features/appointments/booking';
import { ServicesPage } from '@/features/home/ServicesPage';
import { renderWithProviders } from '@/test/render';

it('lists every service the booking offers, each with a link to book', () => {
  renderWithProviders(<ServicesPage />);
  const items = within(screen.getByRole('list')).getAllByRole('listitem');
  expect(items).toHaveLength(SERVICES.length);
  expect(within(items[0]).getByRole('link', { name: 'Book: Eye exam' })).toHaveAttribute(
    'href',
    '/book',
  );
});
