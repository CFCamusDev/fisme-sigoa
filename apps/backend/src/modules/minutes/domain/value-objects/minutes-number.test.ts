import { describe, expect, it } from 'vitest';
import { InvalidMinutesDataError } from '../errors/invalid-minutes-data-error.js';
import { MinutesNumber } from './minutes-number.js';

describe('MinutesNumber', () => {
  it('formats AM-EPIS-01/2027 from program code, sequence and year', () => {
    const number = MinutesNumber.of({ programCode: 'EPIS', year: 2027, sequence: 1 });

    expect(number.value).toBe('AM-EPIS-01/2027');
    expect(number.sequence).toBe(1);
  });

  it('keeps all digits when the sequence has more than two', () => {
    expect(MinutesNumber.of({ programCode: 'EPIS', year: 2027, sequence: 100 }).value).toBe(
      'AM-EPIS-100/2027',
    );
  });

  it('trims the program code', () => {
    expect(MinutesNumber.of({ programCode: ' EPIS ', year: 2027, sequence: 12 }).value).toBe(
      'AM-EPIS-12/2027',
    );
  });

  it.each([0, -1, 1.5, Number.NaN])('rejects the sequence %s', (sequence) => {
    expect(() => MinutesNumber.of({ programCode: 'EPIS', year: 2027, sequence })).toThrow(
      InvalidMinutesDataError,
    );
  });

  it('rejects an empty program code', () => {
    expect(() => MinutesNumber.of({ programCode: '  ', year: 2027, sequence: 1 })).toThrow(
      InvalidMinutesDataError,
    );
  });

  it.each([1899, 2201, 2027.5])('rejects the year %s', (year) => {
    expect(() => MinutesNumber.of({ programCode: 'EPIS', year, sequence: 1 })).toThrow(
      InvalidMinutesDataError,
    );
  });

  it('takes the year from the session date in UTC around the new year', () => {
    expect(MinutesNumber.yearOf(new Date('2026-12-31T00:00:00.000Z'))).toBe(2026);
    expect(MinutesNumber.yearOf(new Date('2027-01-01T00:00:00.000Z'))).toBe(2027);
  });
});
