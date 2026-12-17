import { describe, expect, it } from 'vitest';
import type { StudentRecord } from '../entities/student-record.js';
import { resolveDisabledRecord } from './disabled-student-record.js';

describe('resolveDisabledRecord (HU-096, T-096-25)', () => {
  const now = new Date('2026-12-01T10:00:00.000Z');
  const baseRecord: StudentRecord = {
    id: 'rec-1',
    measurementId: 'meas-1',
    studentId: 'stu-1',
    status: 'PENDING',
    notEvaluatedReason: null,
    notEvaluatedDetail: null,
    teacherComment: null,
    createdBy: 'teacher-1',
    updatedBy: null,
    createdAt: now,
    updatedAt: now,
  };

  it('derives NOT_EVALUATED with reason DISABLED when enrollment is DISABLED', () => {
    const resolved = resolveDisabledRecord(baseRecord, 'DISABLED');
    expect(resolved.status).toBe('NOT_EVALUATED');
    expect(resolved.notEvaluatedReason).toBe('DISABLED');
    expect(resolved.notEvaluatedDetail).toBeNull();
  });

  it('keeps the original record when enrollment is ACTIVE or already NOT_EVALUATED', () => {
    expect(resolveDisabledRecord(baseRecord, 'ACTIVE')).toBe(baseRecord);

    const withdrawn: StudentRecord = {
      ...baseRecord,
      status: 'NOT_EVALUATED',
      notEvaluatedReason: 'WITHDRAWN',
    };
    expect(resolveDisabledRecord(withdrawn, 'DISABLED')).toBe(withdrawn);
  });
});
