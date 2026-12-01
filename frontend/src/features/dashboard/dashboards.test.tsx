import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PatientDashboard } from '@/features/dashboard/PatientDashboard';
import { StaffDashboard } from '@/features/dashboard/StaffDashboard';
import { fakeUser, renderWithProviders } from '@/test/render';

describe('dashboards', () => {
  it('staff dashboard greets by first name and shows no revenue', () => {
    renderWithProviders(<StaffDashboard />, {
      user: fakeUser({ role: 'staff', fullName: 'Sam Staff' }),
    });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/, Sam$/);
    expect(document.body.textContent).not.toMatch(/revenue/i);
  });

  it('patient dashboard greets like staff, then shows the visit, summary, records and frames', () => {
    renderWithProviders(<PatientDashboard />, {
      user: fakeUser({ role: 'patient', fullName: 'Pat Patient' }),
    });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Good \w+, Pat$/);
    for (const name of ['Latest prescription', 'Visit history', 'Find frames that suit you']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    for (const label of ['Total visits', 'Last examination', 'Patient ID']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'Find my frames' })).toHaveAttribute(
      'href',
      '/me/frame-finder',
    );
  });
});
