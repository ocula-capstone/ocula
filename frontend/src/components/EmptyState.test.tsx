import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ApiError, NETWORK_ERROR, NO_ACCESS } from '@/api/client';
import { ErrorState } from '@/components/EmptyState';

describe('ErrorState', () => {
  it("shows the server's message with Try again", () => {
    render(
      <ErrorState error={new ApiError(500, 'server_error', 'Server broke')} onRetry={() => {}} />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Server broke');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('says the account has no access, with no Try again, when the server refuses it (403)', () => {
    const refused = new ApiError(403, 'forbidden', 'You do not have access to this.');
    render(<ErrorState error={refused} onRetry={() => {}} />);
    expect(screen.getByRole('alert')).toHaveTextContent(NO_ACCESS);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('says offline when the server could not be reached', () => {
    render(<ErrorState error={null} />);
    expect(screen.getByRole('alert')).toHaveTextContent(NETWORK_ERROR);
  });
});
