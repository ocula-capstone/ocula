import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { expect, it } from 'vitest';
import { AboutPage, ContactPage } from '@/features/home/ClinicInfoPages';
import { HomePage } from '@/features/home/HomePage';
import { fakeUser, renderWithProviders } from '@/test/render';

it('puts the site links in a top bar, above the page', () => {
  renderWithProviders(<HomePage />);
  const site = screen.getByRole('navigation', { name: 'Site' });
  for (const name of ['Home', 'Services', 'Branches', 'Doctors', 'About us', 'Contact']) {
    expect(within(site).getByRole('link', { name })).toBeInTheDocument();
  }
  expect(
    screen.getByRole('link', { name: 'Log in' }).compareDocumentPosition(screen.getByRole('main')),
  ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(site.compareDocumentPosition(screen.getByRole('main'))).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
  expect(within(screen.getByRole('contentinfo')).queryByRole('link', { name: 'Services' })).toBe(
    null,
  );
});

it('tabs through the top bar in the order it shows: the clinic, Home… Contact, then Log in', async () => {
  renderWithProviders(<HomePage />);
  const order: (string | null | undefined)[] = [];
  for (let i = 0; i < 8; i += 1) {
    await userEvent.tab();
    order.push(document.activeElement?.textContent);
  }
  expect(order).toEqual([
    'MRB Optical Clinic',
    'Home',
    'Services',
    'Branches',
    'Doctors',
    'About us',
    'Contact',
    'Log in',
  ]);
});

it('marks the page open in the top bar, by more than colour', () => {
  renderWithProviders(<HomePage />);
  const home = within(screen.getByRole('navigation', { name: 'Site' })).getByRole('link', {
    name: 'Home',
  });
  expect(home).toHaveAttribute('aria-current', 'page');
  expect(home).toHaveClass('underline');
});

it('offers a signed-in visitor their own home instead of Log in', () => {
  renderWithProviders(<HomePage />, { user: fakeUser({ role: 'patient' }) });
  expect(screen.queryByRole('link', { name: 'Log in' })).toBeNull();
  expect(screen.getByRole('link', { name: 'My account' })).toHaveAttribute('href', '/me');
});

it('opens About us and Contact from the top bar', async () => {
  renderWithProviders(
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/contact" element={<ContactPage />} />
    </Routes>,
  );
  await userEvent.click(screen.getByRole('link', { name: 'About us' }));
  expect(screen.getByRole('heading', { level: 1, name: 'About us' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('link', { name: 'Contact' }));
  expect(screen.getByRole('heading', { level: 1, name: 'Contact us' })).toBeInTheDocument();
  // The clinic's own details are never made up here.
  expect(screen.getByText(/phone, email and address coming soon/i)).toBeInTheDocument();
});

it('takes clinic staff to their own sign-in with one click', async () => {
  renderWithProviders(
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/clinic/login" element={<p>clinic sign-in</p>} />
    </Routes>,
  );
  await userEvent.click(screen.getByRole('link', { name: 'Clinic staff sign-in' }));
  expect(screen.getByText('clinic sign-in')).toBeInTheDocument();
});
