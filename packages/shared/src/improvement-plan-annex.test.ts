import { describe, expect, it } from 'vitest';
import { IMPROVEMENT_PLAN_ID_MAX_LENGTH } from './improvement-plans.js';
import {
  IMPROVEMENT_PLAN_ANNEX_TEMPLATE_CODE,
  improvementPlanAnnexParamsSchema,
} from './improvement-plan-annex.js';

describe('improvementPlanAnnexParamsSchema (HU-068)', () => {
  it('accepts a bounded plan id and exposes the FO-04 template code', () => {
    expect(improvementPlanAnnexParamsSchema.parse({ id: ' plan-1 ' })).toEqual({ id: 'plan-1' });
    expect(IMPROVEMENT_PLAN_ANNEX_TEMPLATE_CODE).toBe('FO-04');
  });

  it('rejects empty, oversized and unknown fields', () => {
    const invalid = [
      {},
      { id: '' },
      { id: 'x'.repeat(IMPROVEMENT_PLAN_ID_MAX_LENGTH + 1) },
      { id: 'plan-1', extra: true },
    ];
    for (const value of invalid) {
      expect(improvementPlanAnnexParamsSchema.safeParse(value).success).toBe(false);
    }
  });
});
