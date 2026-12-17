import { describe, expect, it } from 'vitest';
import { Resolution } from '../domain/entities/resolution.js';
import { buildResolutionDto } from './resolution-dto.js';

describe('resolution-dto (HU-096, INC-2)', () => {
  it('exposes hasLinkedImprovementPlan', () => {
    const resolution = Resolution.register({
      id: 'res-plan-1',
      type: 'IMPROVEMENT_PLAN',
      number: 'RD-PM-01/2027',
      issuedOn: new Date('2027-03-01T00:00:00.000Z'),
      catalogVersionId: null,
      actorId: 'user-1',
      now: new Date('2027-03-01T10:00:00.000Z'),
    });

    expect(buildResolutionDto(resolution, false).hasLinkedImprovementPlan).toBe(false);
    expect(buildResolutionDto(resolution, true).hasLinkedImprovementPlan).toBe(true);
  });
});
