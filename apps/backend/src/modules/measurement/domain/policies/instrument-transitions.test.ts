import { describe, expect, it } from 'vitest';
import {
  InstrumentNotSubmittableError,
  InstrumentObservationRequiredError,
  InvalidInstrumentTransitionError,
} from '../errors/instrument-errors.js';
import { INSTRUMENT_STATUSES } from '../value-objects/instrument-status.js';
import {
  assertInstrumentSubmittable,
  assertInstrumentTransition,
  canTransitionInstrument,
  INSTRUMENT_OBSERVATION_MAX_LENGTH,
  INSTRUMENT_TRANSITIONS,
  planObservation,
} from './instrument-transitions.js';

const VALID_TRANSITIONS = new Set([
  'DRAFT->PENDING_APPROVAL',
  'RETURNED->PENDING_APPROVAL',
  'PENDING_APPROVAL->RETURNED',
  'PENDING_APPROVAL->APPROVED',
  'APPROVED->OBSOLETE',
]);

describe('instrument-transitions (HU-057, T-057-12)', () => {
  it('allows every valid transition and rejects every invalid transition', () => {
    for (const from of INSTRUMENT_STATUSES) {
      for (const to of INSTRUMENT_STATUSES) {
        const key = `${from}->${to}`;
        if (VALID_TRANSITIONS.has(key)) {
          expect(canTransitionInstrument(from, to)).toBe(true);
          expect(() => assertInstrumentTransition(from, to)).not.toThrow();
        } else {
          expect(canTransitionInstrument(from, to)).toBe(false);
          expect(() => assertInstrumentTransition(from, to)).toThrow(
            InvalidInstrumentTransitionError,
          );
        }
      }
    }
  });

  it('moves an instrument in approval to returned when observed with a comment', () => {
    expect(INSTRUMENT_TRANSITIONS.PENDING_APPROVAL).toContain('RETURNED');
    expect(() => assertInstrumentTransition('PENDING_APPROVAL', 'RETURNED')).not.toThrow();
    expect(planObservation('  Falta precisar el nivel inicial.  ')).toBe(
      'Falta precisar el nivel inicial.',
    );
  });

  it('rejects empty, whitespace-only, or oversized observation comments', () => {
    expect(() => planObservation('')).toThrow(InstrumentObservationRequiredError);
    expect(() => planObservation('   \t\n  ')).toThrow(InstrumentObservationRequiredError);

    const maxValid = 'a'.repeat(INSTRUMENT_OBSERVATION_MAX_LENGTH);
    expect(planObservation(maxValid)).toBe(maxValid);

    const oversized = 'a'.repeat(INSTRUMENT_OBSERVATION_MAX_LENGTH + 1);
    expect(() => planObservation(oversized)).toThrow(InstrumentObservationRequiredError);
  });

  it('refuses to submit an institutional example instrument', () => {
    expect(() =>
      assertInstrumentSubmittable({
        courseOfferingId: null,
        status: 'DRAFT',
      }),
    ).toThrow(InstrumentNotSubmittableError);
  });

  it('allows submitting course instruments in draft or returned status only', () => {
    expect(() =>
      assertInstrumentSubmittable({
        courseOfferingId: 'offering-1',
        status: 'DRAFT',
      }),
    ).not.toThrow();

    expect(() =>
      assertInstrumentSubmittable({
        courseOfferingId: 'offering-1',
        status: 'RETURNED',
      }),
    ).not.toThrow();

    for (const status of ['PENDING_APPROVAL', 'APPROVED', 'OBSOLETE'] as const) {
      expect(() =>
        assertInstrumentSubmittable({
          courseOfferingId: 'offering-1',
          status,
        }),
      ).toThrow(InvalidInstrumentTransitionError);
    }
  });
});
