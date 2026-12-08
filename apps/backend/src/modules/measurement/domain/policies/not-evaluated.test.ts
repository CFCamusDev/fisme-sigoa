import { describe, expect, it } from 'vitest';
import { InvalidNotEvaluatedReasonError } from '../errors/measurement-errors.js';
import { NOT_EVALUATED_DETAIL_MAX_LENGTH } from '../value-objects/not-evaluated-reason.js';
import { normalizeNotEvaluated } from './not-evaluated.js';

describe('not-evaluated', () => {
  it('requires a reason and a detail for OTHER', () => {
    expect(() => normalizeNotEvaluated({ reason: '' })).toThrow(InvalidNotEvaluatedReasonError);
    expect(() => normalizeNotEvaluated({ reason: null })).toThrow(InvalidNotEvaluatedReasonError);
    expect(() => normalizeNotEvaluated({ reason: 'UNKNOWN' })).toThrow(
      InvalidNotEvaluatedReasonError,
    );

    expect(() => normalizeNotEvaluated({ reason: 'OTHER' })).toThrow(
      InvalidNotEvaluatedReasonError,
    );
    expect(() => normalizeNotEvaluated({ reason: 'OTHER', detail: '   ' })).toThrow(
      InvalidNotEvaluatedReasonError,
    );
  });

  it('accepts the four valid reasons and trims OTHER detail', () => {
    expect(normalizeNotEvaluated({ reason: 'DID_NOT_SUBMIT' })).toEqual({
      reason: 'DID_NOT_SUBMIT',
      detail: null,
    });
    expect(normalizeNotEvaluated({ reason: 'DISABLED', detail: '   ' })).toEqual({
      reason: 'DISABLED',
      detail: null,
    });
    expect(normalizeNotEvaluated({ reason: 'WITHDRAWN', detail: null })).toEqual({
      reason: 'WITHDRAWN',
      detail: null,
    });
    expect(normalizeNotEvaluated({ reason: 'OTHER', detail: '  Viaje académico  ' })).toEqual({
      reason: 'OTHER',
      detail: 'Viaje académico',
    });
  });

  it('rejects a detail when reason is not OTHER', () => {
    expect(() => normalizeNotEvaluated({ reason: 'DID_NOT_SUBMIT', detail: 'No asistió' })).toThrow(
      InvalidNotEvaluatedReasonError,
    );
    expect(() => normalizeNotEvaluated({ reason: 'DISABLED', detail: 'Faltas' })).toThrow(
      InvalidNotEvaluatedReasonError,
    );
    expect(() => normalizeNotEvaluated({ reason: 'WITHDRAWN', detail: 'Retiro' })).toThrow(
      InvalidNotEvaluatedReasonError,
    );
  });

  it('enforces the 200 character maximum on OTHER detail', () => {
    const exactLimit = 'a'.repeat(NOT_EVALUATED_DETAIL_MAX_LENGTH);
    expect(normalizeNotEvaluated({ reason: 'OTHER', detail: exactLimit })).toEqual({
      reason: 'OTHER',
      detail: exactLimit,
    });

    const overLimit = 'a'.repeat(NOT_EVALUATED_DETAIL_MAX_LENGTH + 1);
    expect(() => normalizeNotEvaluated({ reason: 'OTHER', detail: overLimit })).toThrow(
      InvalidNotEvaluatedReasonError,
    );
  });
});
