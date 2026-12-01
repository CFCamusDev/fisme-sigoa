import { describe, expect, it } from 'vitest';
import { surveyRuleFor } from './survey-process-rules.js';

describe('surveyRuleFor (T-034-23)', () => {
  it('maps every process type with survey to its annex template, collection and scale', () => {
    expect(surveyRuleFor('P611')).toEqual({
      processType: 'P611',
      templateCode: 'ENC-A5',
      collection: 'OE',
      defaultScaleCode: 'LIKERT_5',
      order: 1,
    });
    expect(surveyRuleFor('P612')).toEqual({
      processType: 'P612',
      templateCode: 'ENC-A6',
      collection: 'OE',
      defaultScaleCode: 'EVIDENCE_4',
      order: 2,
    });
    expect(surveyRuleFor('P613')).toEqual({
      processType: 'P613',
      templateCode: 'ENC-A5',
      collection: 'OE',
      defaultScaleCode: 'NUMERIC_1_5',
      order: 3,
    });
    expect(surveyRuleFor('P621')).toEqual({
      processType: 'P621',
      templateCode: 'ENC-A9',
      collection: 'AG',
      defaultScaleCode: 'LIKERT_5',
      order: 4,
    });
    expect(surveyRuleFor('P623')).toEqual({
      processType: 'P623',
      templateCode: 'ENC-A10',
      collection: 'AG',
      defaultScaleCode: 'EVIDENCE_4',
      order: 5,
    });
  });

  it('returns null for the direct measurement process', () => {
    expect(surveyRuleFor('P622')).toBeNull();
  });
});
