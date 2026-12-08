import {
  COURSE_MEASUREMENT_STATUSES,
  MEASUREMENT_RETURN_OBSERVATIONS_MAX_LENGTH,
} from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import type { CourseMeasurementStatus } from '../entities/course-measurement.js';
import { RETURN_OBSERVATIONS_MAX_LENGTH } from './measurement-transitions.js';

describe('measurement shared parity', () => {
  it('keeps the return observations limit aligned with the shared schema', () => {
    expect(RETURN_OBSERVATIONS_MAX_LENGTH).toBe(MEASUREMENT_RETURN_OBSERVATIONS_MAX_LENGTH);
  });

  it('keeps the measurement statuses aligned with the domain type', () => {
    const domainStatuses: readonly CourseMeasurementStatus[] = ['IN_PROGRESS', 'SENT', 'REVIEWED'];

    expect([...COURSE_MEASUREMENT_STATUSES].sort()).toEqual([...domainStatuses].sort());
  });
});
