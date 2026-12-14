import { cleanCompanyName, companyKey } from './company-name.js';

describe('company names', () => {
  it('tidies spaces for display', () => {
    expect(cleanCompanyName('  Acme   Corp ')).toBe('Acme Corp');
  });

  it('gives the same key to names that differ only in case, spaces or punctuation', () => {
    expect(companyKey('ACME Corp.')).toBe('acme corp');
    expect(companyKey(' acme  corp ')).toBe('acme corp');
    expect(companyKey('Acme-Corp')).toBe('acme corp');
  });

  it('keeps letters such as ñ', () => {
    expect(companyKey('Parañaque Foods, Inc.')).toBe('parañaque foods inc');
  });

  it('is empty when there are no letters or digits', () => {
    expect(companyKey(' .- ')).toBe('');
  });
});
