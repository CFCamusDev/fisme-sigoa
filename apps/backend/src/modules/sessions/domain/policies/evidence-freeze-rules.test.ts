import { describe, expect, it } from 'vitest';
import { ConflictError } from '../../../../shared/errors/app-error.js';
import { SessionEvidenceFrozenError } from '../errors/session-evidence-frozen-error.js';
import { isEvidenceFrozen } from './evidence-freeze-rules.js';

describe('isEvidenceFrozen (HU-093, CA2)', () => {
  it('returns false when there are no linked minutes', () => {
    expect(isEvidenceFrozen([])).toBe(false);
  });

  it('returns false when linked minutes are only DRAFT or VOIDED', () => {
    expect(isEvidenceFrozen([{ minutesStatus: 'DRAFT' }, { minutesStatus: 'VOIDED' }])).toBe(false);
  });

  it('returns true when at least one linked minutes is IN_REVIEW or SIGNED', () => {
    expect(isEvidenceFrozen([{ minutesStatus: 'IN_REVIEW' }])).toBe(true);
    expect(isEvidenceFrozen([{ minutesStatus: 'VOIDED' }, { minutesStatus: 'SIGNED' }])).toBe(true);
    expect(
      isEvidenceFrozen([
        { minutesStatus: 'DRAFT' },
        { minutesStatus: 'VOIDED' },
        { minutesStatus: 'IN_REVIEW' },
      ]),
    ).toBe(true);
  });
});

describe('SessionEvidenceFrozenError', () => {
  it('exposes a 409 ConflictError with the exact message required by CA2', () => {
    const error = new SessionEvidenceFrozenError();

    expect(error).toBeInstanceOf(ConflictError);
    expect(error.httpStatus).toBe(409);
    expect(error.message).toBe('La evidencia forma parte de un acta en revisión o firmada');
  });
});
