import type { ProcessTypeValue } from '@sigoa/shared';

export type SurveyCatalogCollection = 'OE' | 'AG';

export interface SurveyProcessRule {
  readonly processType: ProcessTypeValue;
  readonly templateCode: string;
  readonly collection: SurveyCatalogCollection;
  readonly defaultScaleCode: string;
  readonly order: number;
}

const SURVEY_PROCESS_RULES: Readonly<Partial<Record<ProcessTypeValue, SurveyProcessRule>>> = {
  P611: {
    processType: 'P611',
    templateCode: 'ENC-A5',
    collection: 'OE',
    defaultScaleCode: 'LIKERT_5',
    order: 1,
  },
  P612: {
    processType: 'P612',
    templateCode: 'ENC-A6',
    collection: 'OE',
    defaultScaleCode: 'EVIDENCE_4',
    order: 2,
  },
  P613: {
    processType: 'P613',
    templateCode: 'ENC-A5',
    collection: 'OE',
    defaultScaleCode: 'NUMERIC_1_5',
    order: 3,
  },
  P621: {
    processType: 'P621',
    templateCode: 'ENC-A9',
    collection: 'AG',
    defaultScaleCode: 'LIKERT_5',
    order: 4,
  },
  P623: {
    processType: 'P623',
    templateCode: 'ENC-A10',
    collection: 'AG',
    defaultScaleCode: 'EVIDENCE_4',
    order: 5,
  },
};

export function surveyRuleFor(processType: ProcessTypeValue): SurveyProcessRule | null {
  return SURVEY_PROCESS_RULES[processType] ?? null;
}
