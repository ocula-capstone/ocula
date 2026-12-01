import { describe, expect, it } from 'vitest';
import { statusTone } from '@/components/statusTone';

describe('statusTone', () => {
  it('gives each step of a visit its own colour, the same on every screen', () => {
    expect(statusTone('Booked')).toBe('neutral');
    expect(statusTone('Waiting')).toBe('warning');
    expect(statusTone('In exam')).toBe('info');
    expect(statusTone('Exam done')).toBe('success');
    expect(statusTone('Completed')).toBe('brand');
    expect(statusTone('Cancelled')).toBe('neutral');
    expect(statusTone('No-show')).toBe('danger');
  });

  it('leaves a word it does not know neutral', () => {
    expect(statusTone('Something else')).toBe('neutral');
  });
});
