import { describe, expect, it } from 'vitest';
import { InstrumentNotEditableError } from '../errors/instrument-errors.js';
import { assertInstrumentContentEditable, INSTRUMENT_STATUSES } from './instrument-status.js';

describe('instrument-status (HU-055, RS-003, LS 5.10)', () => {
  it('allows editing only in draft and returned', () => {
    for (const status of INSTRUMENT_STATUSES) {
      const instrument = { courseOfferingId: 'offering-1', status };
      if (status === 'DRAFT' || status === 'RETURNED') {
        expect(() => assertInstrumentContentEditable(instrument)).not.toThrow();
      } else {
        expect(() => assertInstrumentContentEditable(instrument)).toThrow(
          InstrumentNotEditableError,
        );
      }
    }
  });

  it('refuses to edit an example', () => {
    expect(() =>
      assertInstrumentContentEditable({
        courseOfferingId: null,
        status: 'APPROVED',
      }),
    ).toThrow(InstrumentNotEditableError);

    expect(() =>
      assertInstrumentContentEditable({
        courseOfferingId: null,
        status: 'DRAFT',
      }),
    ).toThrow(InstrumentNotEditableError);
  });
});
