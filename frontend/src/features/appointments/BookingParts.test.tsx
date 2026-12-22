import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TimeGrid } from '@/features/appointments/BookingParts';

const grid = () =>
  render(
    <TimeGrid
      times={[
        { time: '9:00 AM', taken: true },
        { time: '9:30 AM', taken: false },
        { time: '8:30 AM', taken: true, past: true },
      ]}
      value=""
      onChange={() => undefined}
    />,
  );

describe('TimeGrid', () => {
  it('shows a taken time as booked, without saying who has it', () => {
    grid();
    expect(screen.getByLabelText('9:00 AM, booked')).toHaveAttribute('title', 'Booked');
  });

  it('lets a free time be picked and greys out a passed one', () => {
    grid();
    expect(screen.getByRole('button', { name: '9:30 AM' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '8:30 AM' })).toBeDisabled();
  });
});
