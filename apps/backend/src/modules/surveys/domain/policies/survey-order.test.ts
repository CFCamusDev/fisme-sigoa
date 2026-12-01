import { describe, expect, it } from 'vitest';
import { InvalidSurveyOrderError } from '../errors/invalid-survey-order-error.js';
import { planSurveyReorder, type ReorderableSectionState } from './survey-order.js';

describe('planSurveyReorder (T-034-27)', () => {
  const sections: readonly ReorderableSectionState[] = [
    { id: 'sec-resp', kind: 'RESPONDENT', order: 1, questionIds: ['q-r1'] },
    { id: 'sec-proc-1', kind: 'PROCESS', order: 2, questionIds: ['q-p1', 'q-p2'] },
    { id: 'sec-proc-2', kind: 'PROCESS', order: 3, questionIds: ['q-p3'] },
    { id: 'sec-open', kind: 'OPEN', order: 4, questionIds: ['q-o1'] },
  ];

  it('reorders process sections and questions within a section', () => {
    const plan = planSurveyReorder({
      sections,
      requested: [
        { id: 'sec-resp', questionIds: ['q-r1'] },
        { id: 'sec-proc-2', questionIds: ['q-p3'] },
        { id: 'sec-proc-1', questionIds: ['q-p2', 'q-p1'] },
        { id: 'sec-open', questionIds: ['q-o1'] },
      ],
    });

    expect(plan.hasChanges).toBe(true);
    expect(plan.sectionChanges).toEqual([
      { id: 'sec-proc-2', order: 2 },
      { id: 'sec-proc-1', order: 3 },
    ]);
    expect(plan.questionChanges).toEqual([
      { id: 'q-p2', order: 1 },
      { id: 'q-p1', order: 2 },
    ]);
  });

  it('detects no changes when order is identical', () => {
    const plan = planSurveyReorder({
      sections,
      requested: [
        { id: 'sec-resp', questionIds: ['q-r1'] },
        { id: 'sec-proc-1', questionIds: ['q-p1', 'q-p2'] },
        { id: 'sec-proc-2', questionIds: ['q-p3'] },
        { id: 'sec-open', questionIds: ['q-o1'] },
      ],
    });

    expect(plan.hasChanges).toBe(false);
    expect(plan.sectionChanges).toEqual([]);
    expect(plan.questionChanges).toEqual([]);
  });

  it('rejects moving the respondent section or open section from their anchor positions', () => {
    expect(() =>
      planSurveyReorder({
        sections,
        requested: [
          { id: 'sec-proc-1', questionIds: ['q-p1', 'q-p2'] },
          { id: 'sec-resp', questionIds: ['q-r1'] },
          { id: 'sec-proc-2', questionIds: ['q-p3'] },
          { id: 'sec-open', questionIds: ['q-o1'] },
        ],
      }),
    ).toThrow(InvalidSurveyOrderError);

    expect(() =>
      planSurveyReorder({
        sections,
        requested: [
          { id: 'sec-resp', questionIds: ['q-r1'] },
          { id: 'sec-proc-1', questionIds: ['q-p1', 'q-p2'] },
          { id: 'sec-open', questionIds: ['q-o1'] },
          { id: 'sec-proc-2', questionIds: ['q-p3'] },
        ],
      }),
    ).toThrow(InvalidSurveyOrderError);
  });

  it('rejects moving a question across sections or omitting questions', () => {
    expect(() =>
      planSurveyReorder({
        sections,
        requested: [
          { id: 'sec-resp', questionIds: ['q-r1'] },
          { id: 'sec-proc-1', questionIds: ['q-p1', 'q-p3'] },
          { id: 'sec-proc-2', questionIds: ['q-p2'] },
          { id: 'sec-open', questionIds: ['q-o1'] },
        ],
      }),
    ).toThrow(InvalidSurveyOrderError);
  });
});
