import { describe, expect, it } from 'vitest';
import { SAMPLE_SURVEY_DTO } from '../test/surveys-fixtures';
import { buildReorderRequest } from './survey-order';

describe('buildReorderRequest (T-034-20)', () => {
  it('moves a question up and down inside its section', () => {
    const down = buildReorderRequest(SAMPLE_SURVEY_DTO, {
      kind: 'question',
      sectionId: 'sec-ag',
      questionId: 'q-ag-1',
      direction: 'down',
    });

    expect(down?.sections.find((s) => s.id === 'sec-ag')?.questionIds).toEqual([
      'q-ag-no-scale',
      'q-ag-1',
    ]);

    const up = buildReorderRequest(SAMPLE_SURVEY_DTO, {
      kind: 'question',
      sectionId: 'sec-ag',
      questionId: 'q-ag-no-scale',
      direction: 'up',
    });

    expect(up?.sections.find((s) => s.id === 'sec-ag')?.questionIds).toEqual([
      'q-ag-no-scale',
      'q-ag-1',
    ]);
  });

  it('does not move the first question up nor the last one down', () => {
    expect(
      buildReorderRequest(SAMPLE_SURVEY_DTO, {
        kind: 'question',
        sectionId: 'sec-ag',
        questionId: 'q-ag-1',
        direction: 'up',
      }),
    ).toBeNull();

    expect(
      buildReorderRequest(SAMPLE_SURVEY_DTO, {
        kind: 'question',
        sectionId: 'sec-ag',
        questionId: 'q-ag-no-scale',
        direction: 'down',
      }),
    ).toBeNull();
  });

  it('moves a process section keeping the respondent first and the open section last', () => {
    const moved = buildReorderRequest(SAMPLE_SURVEY_DTO, {
      kind: 'section',
      sectionId: 'sec-oe',
      direction: 'down',
    });

    expect(moved?.sections.map((s) => s.id)).toEqual(['sec-resp', 'sec-ag', 'sec-oe', 'sec-open']);

    expect(
      buildReorderRequest(SAMPLE_SURVEY_DTO, {
        kind: 'section',
        sectionId: 'sec-oe',
        direction: 'up',
      }),
    ).toBeNull();

    expect(
      buildReorderRequest(SAMPLE_SURVEY_DTO, {
        kind: 'section',
        sectionId: 'sec-resp',
        direction: 'down',
      }),
    ).toBeNull();
  });

  it('builds the complete request', () => {
    const request = buildReorderRequest(SAMPLE_SURVEY_DTO, {
      kind: 'section',
      sectionId: 'sec-ag',
      direction: 'up',
    });

    expect(request?.sections).toHaveLength(4);
    expect(request?.sections[0]?.questionIds).toEqual(['q-name', 'q-dni', 'q-pos', 'q-decl']);
  });
});
