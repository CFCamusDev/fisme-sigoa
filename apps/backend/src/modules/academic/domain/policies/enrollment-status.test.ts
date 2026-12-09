import { describe, expect, it } from 'vitest';
import {
  resolveEnrollmentStatusTransition,
  suggestedNotEvaluatedReason,
} from './enrollment-status.js';

describe('enrollment-status', () => {
  it('suggests the disabled reason only for disabled enrollments', () => {
    expect(suggestedNotEvaluatedReason('DISABLED')).toBe('DISABLED');
    expect(suggestedNotEvaluatedReason('ACTIVE')).toBeNull();
  });

  it('allows transitions between ACTIVE and DISABLED and treats same status as idempotent', () => {
    expect(resolveEnrollmentStatusTransition('ACTIVE', 'DISABLED')).toEqual({
      changed: true,
      nextStatus: 'DISABLED',
    });
    expect(resolveEnrollmentStatusTransition('DISABLED', 'ACTIVE')).toEqual({
      changed: true,
      nextStatus: 'ACTIVE',
    });
    expect(resolveEnrollmentStatusTransition('ACTIVE', 'ACTIVE')).toEqual({
      changed: false,
      nextStatus: 'ACTIVE',
    });
    expect(resolveEnrollmentStatusTransition('DISABLED', 'DISABLED')).toEqual({
      changed: false,
      nextStatus: 'DISABLED',
    });
  });
});
