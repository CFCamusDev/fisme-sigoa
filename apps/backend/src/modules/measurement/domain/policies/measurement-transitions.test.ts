import { describe, expect, it } from 'vitest';
import {
  InvalidParametersSnapshotError,
  InvalidReturnObservationsError,
  MeasurementIncompleteError,
  MeasurementInvalidTransitionError,
} from '../errors/measurement-errors.js';
import {
  RETURN_OBSERVATIONS_MAX_LENGTH,
  assertCanReturn,
  assertCanReview,
  assertCanSubmit,
  buildParametersSnapshot,
  findIncompleteRecords,
  normalizeReturnObservations,
} from './measurement-transitions.js';

describe('measurement-transitions', () => {
  it('allows submit only from in progress', () => {
    expect(() => assertCanSubmit('IN_PROGRESS')).not.toThrow();
    expect(() => assertCanSubmit('SENT')).toThrow(MeasurementInvalidTransitionError);
    expect(() => assertCanSubmit('REVIEWED')).toThrow(MeasurementInvalidTransitionError);
  });

  it('allows return and review only from sent', () => {
    expect(() => assertCanReturn('SENT')).not.toThrow();
    expect(() => assertCanReview('SENT')).not.toThrow();
    for (const status of ['IN_PROGRESS', 'REVIEWED'] as const) {
      expect(() => assertCanReturn(status)).toThrow(MeasurementInvalidTransitionError);
      expect(() => assertCanReview(status)).toThrow(MeasurementInvalidTransitionError);
    }
  });

  it('lists records still pending as missing', () => {
    const records = [
      { id: 'a', status: 'EVALUATED' as const },
      { id: 'b', status: 'PENDING' as const },
      { id: 'c', status: 'NOT_EVALUATED' as const },
      { id: 'd', status: 'PENDING' as const },
    ];

    expect(findIncompleteRecords(records).map((record) => record.id)).toEqual(['b', 'd']);
    expect(findIncompleteRecords([])).toEqual([]);
  });

  it('caps the missing students listed in the incomplete error details', () => {
    const missing = Array.from({ length: 80 }, (_, index) => ({
      code: `C${index}`,
      fullName: `Estudiante ${index}`,
    }));

    const error = new MeasurementIncompleteError(missing);

    expect(error.httpStatus).toBe(409);
    expect(error.message).toContain('80');
    expect(error.details).toHaveLength(50);
    expect(error.details?.[0]).toMatchObject({ path: 'records.C0' });
  });

  it('requires trimmed observations within the limit', () => {
    expect(() => normalizeReturnObservations('')).toThrow(InvalidReturnObservationsError);
    expect(() => normalizeReturnObservations('   ')).toThrow(InvalidReturnObservationsError);
    expect(() => normalizeReturnObservations(null)).toThrow(InvalidReturnObservationsError);
    expect(() =>
      normalizeReturnObservations('x'.repeat(RETURN_OBSERVATIONS_MAX_LENGTH + 1)),
    ).toThrow(InvalidReturnObservationsError);

    expect(normalizeReturnObservations('  Revisar el criterio 2  ')).toBe('Revisar el criterio 2');
    expect(normalizeReturnObservations('x'.repeat(RETURN_OBSERVATIONS_MAX_LENGTH))).toHaveLength(
      RETURN_OBSERVATIONS_MAX_LENGTH,
    );
  });

  it('builds a frozen snapshot with sorted keys', () => {
    const source = { UMBRAL_LOGRADO: 14, META_AG: 70, PESO_DIRECTA: 60 };

    const snapshot = buildParametersSnapshot(source);

    expect(Object.keys(snapshot)).toEqual(['META_AG', 'PESO_DIRECTA', 'UMBRAL_LOGRADO']);
    expect(Object.isFrozen(snapshot)).toBe(true);

    source.UMBRAL_LOGRADO = 10;
    expect(snapshot.UMBRAL_LOGRADO).toBe(14);
  });

  it('rejects a snapshot with non finite values', () => {
    expect(() => buildParametersSnapshot({ UMBRAL_LOGRADO: Number.NaN })).toThrow(
      InvalidParametersSnapshotError,
    );
    expect(() => buildParametersSnapshot({ META_AG: Number.POSITIVE_INFINITY })).toThrow(
      InvalidParametersSnapshotError,
    );
  });
});
