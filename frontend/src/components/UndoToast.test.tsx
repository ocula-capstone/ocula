import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UndoToastHost } from '@/components/UndoToast';
import { dismissUndo, showError, showUndo } from '@/lib/undoToast';

afterEach(() => act(() => dismissUndo()));

describe('UndoToastHost', () => {
  it('shows the message with a done mark and a dismiss button', async () => {
    render(<UndoToastHost />);
    act(() => showUndo("Ana Reyes's visit cancelled"));
    const toast = screen.getByRole('status');
    expect(toast).toHaveTextContent("Ana Reyes's visit cancelled");
    expect(toast.querySelector('svg')).not.toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('Undo takes the change back once and closes the message', async () => {
    const undo = vi.fn();
    render(<UndoToastHost />);
    act(() => showUndo('Visit cancelled', undo));
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledOnce();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('a failure shows an alert mark in danger ink instead of the done mark', () => {
    render(<UndoToastHost />);
    act(() => showError('Could not save. Try again.'));
    const toast = screen.getByRole('status');
    expect(toast).toHaveTextContent('Could not save. Try again.');
    expect(toast.querySelector('.lucide-circle-alert')).toHaveClass('text-danger-ink');
    expect(toast.querySelector('.lucide-circle-check')).toBeNull();
  });

  it('a plain message offers no Undo', () => {
    render(<UndoToastHost />);
    act(() => showUndo('Saved'));
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });
});
