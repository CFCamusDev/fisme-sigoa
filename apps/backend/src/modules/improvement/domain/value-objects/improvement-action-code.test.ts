import { describe, expect, it } from 'vitest';
import { InvalidImprovementActionError } from '../errors/improvement-errors.js';
import { ImprovementActionCode } from './improvement-action-code.js';

describe('ImprovementActionCode (HU-064, RN-091)', () => {
  it('formats the code as AM-<program>-NN/YYYY with a two-digit correlative', () => {
    const code = ImprovementActionCode.of({ programCode: 'EPIS', year: 2027, sequence: 1 });
    expect(code.value).toBe('AM-EPIS-01/2027');
  });

  it('keeps counting past 99 without truncating the correlative', () => {
    expect(ImprovementActionCode.of({ programCode: 'EPIS', year: 2027, sequence: 99 }).value).toBe(
      'AM-EPIS-99/2027',
    );
    expect(ImprovementActionCode.of({ programCode: 'EPIS', year: 2027, sequence: 100 }).value).toBe(
      'AM-EPIS-100/2027',
    );
  });

  it('restarts at 01 each year: the same sequence in another year is another code', () => {
    const a = ImprovementActionCode.of({ programCode: 'EPIS', year: 2027, sequence: 1 });
    const b = ImprovementActionCode.of({ programCode: 'EPIS', year: 2028, sequence: 1 });
    expect(a.value).not.toBe(b.value);
    expect(b.value).toBe('AM-EPIS-01/2028');
  });

  it('takes the year from the registration date in UTC', () => {
    expect(ImprovementActionCode.yearOf(new Date('2027-12-31T23:59:59.000Z'))).toBe(2027);
    expect(ImprovementActionCode.yearOf(new Date('2028-01-01T00:00:00.000Z'))).toBe(2028);
  });

  it.each([
    { programCode: '  ', year: 2027, sequence: 1 },
    { programCode: 'EPIS', year: 1800, sequence: 1 },
    { programCode: 'EPIS', year: 2027.5, sequence: 1 },
    { programCode: 'EPIS', year: 2027, sequence: 0 },
    { programCode: 'EPIS', year: 2027, sequence: 1.5 },
  ])('rejects invalid parts %j', (props) => {
    expect(() => ImprovementActionCode.of(props)).toThrow(InvalidImprovementActionError);
  });
});
