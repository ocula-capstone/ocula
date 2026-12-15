import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { OptionMenu } from '@/components/OptionMenu';

const options = [
  { value: 'a', label: 'Overdue recall', count: 3 },
  { value: 'b', label: 'Due today', count: 0 },
];

describe('OptionMenu counts', () => {
  it('shows how many match, but leaves out a zero', async () => {
    render(
      <OptionMenu
        multi
        label="Status"
        summary="Select"
        options={options}
        selected={[]}
        onChange={() => {}}
      />,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: /^Status/ }));
    expect(
      await screen.findByRole('menuitemcheckbox', { name: 'Overdue recall 3' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('menuitemcheckbox', { name: 'Due today' })).toBeInTheDocument();
  });
});

describe('OptionMenu multi picks', () => {
  // Ticks "Due today" while "Overdue recall" is already picked, and returns what the menu sent.
  const tickSecond = async (pickOrder?: boolean) => {
    let sent: string[] = [];
    render(
      <OptionMenu
        multi
        pickOrder={pickOrder}
        label="Status"
        summary="Select"
        options={options}
        selected={['b']}
        onChange={(v) => (sent = v)}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^Status/ }));
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Overdue recall 3' }));
    return sent;
  };

  it('keeps the picks in the menu order, whatever order they were ticked', async () => {
    expect(await tickSecond()).toEqual(['a', 'b']);
  });

  it('keeps the ticking order with pickOrder (Sort by)', async () => {
    expect(await tickSecond(true)).toEqual(['b', 'a']);
  });
});
