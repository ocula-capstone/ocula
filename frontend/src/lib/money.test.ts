import { describe, expect, it } from 'vitest';
import { amountError, formatPeso, sumCentavos, toCentavos, formatPesoShort } from '@/lib/money';

describe('toCentavos', () => {
  it('parses decimal strings and integers', () => {
    expect(toCentavos('1234.5')).toBe(123450);
    expect(toCentavos('0.07')).toBe(7);
    expect(toCentavos(12)).toBe(1200);
  });

  it('parses negatives', () => {
    expect(toCentavos('-0.05')).toBe(-5);
    expect(toCentavos('-12.30')).toBe(-1230);
  });

  it('never returns negative zero', () => {
    expect(toCentavos('-0')).toBe(0);
  });

  it('rejects anything that is not an amount of at most two decimals', () => {
    expect(() => toCentavos('abc')).toThrow('Invalid amount');
    expect(() => toCentavos('')).toThrow('Invalid amount');
    expect(() => toCentavos('1.234')).toThrow('Invalid amount');
    expect(() => toCentavos(Number.NaN)).toThrow('Invalid amount');
  });
});

describe('sumCentavos', () => {
  it('sums without float error', () => {
    expect(sumCentavos(['0.10', '0.20'])).toBe(30);
  });

  it('sums an empty list to zero', () => {
    expect(sumCentavos([])).toBe(0);
  });
});

describe('formatPeso', () => {
  it('formats with a peso sign, separators and two decimals', () => {
    expect(formatPeso('1234.5')).toBe('₱1,234.50');
    expect(formatPeso(0)).toBe('₱0.00');
    expect(formatPeso('1000000')).toBe('₱1,000,000.00');
  });

  it('puts the minus sign before the peso sign', () => {
    expect(formatPeso('-5')).toBe('-₱5.00');
  });
});

describe('formatPesoShort', () => {
  it('drops the centavos when the amount is whole pesos', () => {
    expect(formatPesoShort(6450)).toBe('₱6,450');
    expect(formatPesoShort('3200.00')).toBe('₱3,200');
    expect(formatPesoShort(0)).toBe('₱0');
  });

  it('keeps the centavos when there are some', () => {
    expect(formatPesoShort('6450.50')).toBe('₱6,450.50');
    expect(formatPesoShort(0.1 + 0.2)).toBe('₱0.30');
  });
});

describe('amountError', () => {
  it('takes blank, whole pesos and up to 2 decimals, up to the server cap', () => {
    expect(['', '0', '150', '150.5', '9999999.99'].map((t) => amountError(t))).toEqual([
      '',
      '',
      '',
      '',
      '',
    ]);
  });

  it('says why letters, commas, negatives, 3 decimals and amounts past the cap are refused', () => {
    expect(amountError('abc')).toBe('Enter an amount like 150 or 150.50.');
    expect(amountError('1.005')).toBe('Enter an amount like 150 or 150.50.');
    expect(amountError('1,000')).toBe('Type the amount without commas.');
    expect(amountError('-5')).toBe('Enter an amount of 0 or more.');
    expect(amountError('10000000')).toBe('Enter at most ₱9,999,999.99.');
  });
});
