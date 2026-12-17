import { describe, expect, it } from 'vitest';
import type {
  ImprovementAnnexAction,
  ImprovementAnnexSource,
} from '../ports/improvement-annex-reader.js';
import { buildAnnex4RenderData } from './build-annex-4-render-data.js';

function action(index: number, overrides: Partial<ImprovementAnnexAction> = {}) {
  return {
    code: `AM-EPIS-0${index}/2027`,
    name: `Acción ${index}`,
    description: 'Descripción',
    attributeCodes: ['AG-C01', 'AG-C02'],
    objectiveCodes: ['OEP1'],
    deadline: new Date('2027-06-30T00:00:00.000Z'),
    resources: 'Laboratorio',
    goals: 'Meta',
    responsibleName: 'Responsable Ficticio',
    status: 'IN_PROGRESS',
    evidences: [],
    impact: null,
    ...overrides,
  } satisfies ImprovementAnnexAction;
}

function source(actions: ImprovementAnnexAction[]): ImprovementAnnexSource {
  return {
    plan: { id: 'plan-1', year: 2027 },
    actions,
    currentObjectives: [
      { code: 'OEP2', order: 2 },
      { code: 'OEP1', order: 1 },
      { code: 'OEP3', order: 3 },
      { code: 'OEP4', order: 4 },
    ],
    catalogVersionNumber: 2,
  };
}

describe('buildAnnex4RenderData (HU-068, RN-041)', () => {
  it('renders one column per current objective for a plan with 5 actions', () => {
    const data = buildAnnex4RenderData(source([1, 2, 3, 4, 5].map((index) => action(index))));

    expect(data.scalars['plan.semester']).toBe('2027-I y 2027-II');
    expect(data.collections['objectives']?.map((item) => item['objectives.code'])).toEqual([
      'OEP1',
      'OEP2',
      'OEP3',
      'OEP4',
    ]);
    expect(data.collections['actions']).toHaveLength(5);
    for (let index = 0; index < 5; index += 1) {
      expect(data.collections[`actions[${index}].objectives`]).toHaveLength(4);
    }
  });

  it('marks only the objectives matched by code, even when the action came from an older catalog', () => {
    const data = buildAnnex4RenderData(
      source([action(1, { objectiveCodes: ['OEP2', 'OEP3', 'OEP9'] })]),
    );

    expect(
      data.collections['actions[0].objectives']?.map((item) => item['actions.objectiveMark']),
    ).toEqual(['', 'X', 'X', '']);
  });

  it('uses empty text and pending impact for incomplete but valid actions and formats the date', () => {
    const data = buildAnnex4RenderData(source([action(1)]));
    const row = data.collections['actions']![0]!;

    expect(row['actions.evidence']).toBe('');
    expect(row['actions.impact']).toBe('Pendiente');
    expect(row['actions.status']).toBe('En ejecución');
    expect(row['actions.deadline']).toBe('30/06/2027');
    expect(row['actions.attributes']).toBe('AG-C01, AG-C02');
  });

  it('joins evidences and caps them at ten per action', () => {
    const evidences = Array.from({ length: 12 }, (_, index) => ({
      description: `Doc ${index + 1}`,
      url: `https://example.com/${index + 1}`,
    }));
    const data = buildAnnex4RenderData(
      source([action(1, { evidences, impact: 'Impacto positivo' })]),
    );
    const row = data.collections['actions']![0]!;

    expect(row['actions.evidence']?.split('; ')).toHaveLength(10);
    expect(row['actions.evidence']).toContain('Doc 1 (https://example.com/1)');
    expect(row['actions.evidence']).not.toContain('Doc 11');
    expect(row['actions.impact']).toBe('Impacto positivo');
  });
});
