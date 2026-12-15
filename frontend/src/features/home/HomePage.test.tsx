import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { expect, it } from 'vitest';
import { HomePage } from '@/features/home/HomePage';
import { renderWithProviders } from '@/test/render';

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
