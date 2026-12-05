import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PatientPicker, type PatientChoice } from '@/features/appointments/PatientPicker';
import { startFakeServer } from '@/test/fake-server';

vi.mock('@/mocks/samples', () => ({
  agenda: [],
  doctors: [],
  patients: [{ id: 'p1', code: 'P-000001', name: 'Ana Reyes', phone: null, branch: null }],
}));
startFakeServer();

// The picker is controlled, so the test holds the chosen patient the way the booking box does.
function Harness() {
  const [value, setValue] = useState<PatientChoice | null>(null);
  return (
    <QueryClientProvider client={new QueryClient()}>
      <PatientPicker value={value} onChange={setValue} />
    </QueryClientProvider>
  );
}

describe('PatientPicker', () => {
  it('finds a patient on the server and goes back to an empty search after Change', async () => {
    render(<Harness />);
    await userEvent.type(screen.getByLabelText('Search patients'), 'Ana');
    await userEvent.click(await screen.findByRole('button', { name: /Ana Reyes/ }));
    expect(screen.getByText('Ana Reyes')).toBeInTheDocument();
    expect(screen.getByText('P-000001')).toBeInTheDocument();
    expect(screen.queryByLabelText('Search patients')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(screen.getByLabelText('Search patients')).toHaveValue('');
  });

  it('says so when nobody matches', async () => {
    render(<Harness />);
    await userEvent.type(screen.getByLabelText('Search patients'), 'zzzz nobody');
    expect(await screen.findByText('No patient found.')).toBeInTheDocument();
  });
});
