import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TimeGrid } from '@/features/appointments/TimeGrid';
import type { Appointment } from '@/types/clinic';

const taken: Appointment = {
  id: 'a1',
  patient: 'Other Patient',
  branch: 'PASAY',
  day: '2027-03-01',
  time: '9:00 AM',
  service: 'Eye exam',
  doctor: null,
  status: 'Booked',
};
const grid = (hideNames?: boolean) =>
  render(
    <TimeGrid
      branch="PASAY"
      day="2027-03-01"
      doctor={null}
      visits={[taken]}
      value=""
      onChange={() => undefined}
      hideNames={hideNames}
    />,
  );

describe('TimeGrid', () => {
  it('tells staff who has a taken time', () => {
    grid();
    expect(screen.getByLabelText('9:00 AM, booked by Other Patient')).toBeInTheDocument();
  });

  it('never shows a patient who else booked a time', () => {
    grid(true);
    expect(screen.getByLabelText('9:00 AM, booked')).toBeInTheDocument();
    expect(screen.queryByText(/Other Patient/)).toBeNull();
    expect(screen.getByLabelText('9:00 AM, booked')).toHaveAttribute('title', 'Booked');
  });
});
