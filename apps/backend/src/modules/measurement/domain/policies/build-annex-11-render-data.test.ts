import type { Annex11ResponseDto } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { buildAnnex11RenderData } from './build-annex-11-render-data.js';

function makeDto(overrides: Partial<Annex11ResponseDto> = {}): Annex11ResponseDto {
  return {
    measurement: { id: 'm-1', status: 'REVIEWED' },
    general: {
      attributeName: 'Análisis de problemas',
      courseName: 'Programación',
      cycleAndCurriculum: 'Ciclo 3 · Currículo 2',
      evidence: 'Rúbrica del trabajo final',
      teacherName: 'Docente de prueba',
      semesterCode: '2026-I',
    },
    threshold: 14,
    goal: 70,
    indicators: [
      {
        indicatorId: 'i-1',
        code: 'ID01',
        achievedCount: 15,
        notAchievedCount: 5,
        evaluatedCount: 20,
        percentage: 75,
      },
      {
        indicatorId: 'i-2',
        code: 'ID02',
        achievedCount: 1,
        notAchievedCount: 2,
        evaluatedCount: 3,
        percentage: 33.33,
      },
    ],
    indirect: null,
    students: [
      {
        number: 1,
        studentId: 's-1',
        code: 'EST-001',
        fullName: 'Ana de prueba',
        status: 'EVALUATED',
        notEvaluatedReason: null,
        comment: 'Buen trabajo',
        scores: [
          { indicatorId: 'i-1', normalizedScore: 15.5, achieved: true },
          { indicatorId: 'i-2', normalizedScore: 10, achieved: false },
        ],
      },
      {
        number: 2,
        studentId: 's-2',
        code: 'EST-002',
        fullName: 'Beto de prueba',
        status: 'NOT_EVALUATED',
        notEvaluatedReason: 'DID_NOT_SUBMIT',
        comment: null,
        scores: [],
      },
    ],
    ...overrides,
  };
}

describe('buildAnnex11RenderData (RF-060, RN-004)', () => {
  it('fills the general data, the goal and the indirect row', () => {
    const { scalars } = buildAnnex11RenderData(makeDto());

    expect(scalars).toMatchObject({
      'attribute.name': 'Análisis de problemas',
      'course.name': 'Programación',
      'course.cycleAndCurriculum': 'Ciclo 3 · Currículo 2',
      'course.evidence': 'Rúbrica del trabajo final',
      'teacher.name': 'Docente de prueba',
      'results.goal': '70 %',
      'results.indirect': 'Sin medición indirecta registrada',
    });
  });

  it('builds one result row per indicator with formatted percentages', () => {
    const { collections } = buildAnnex11RenderData(makeDto());

    expect(collections['indicators']).toEqual([
      {
        'indicators.code': 'ID01',
        'indicators.achieved': '15',
        'indicators.notAchieved': '5',
        'indicators.evaluated': '20',
        'indicators.percentage': '75 %',
      },
      {
        'indicators.code': 'ID02',
        'indicators.achieved': '1',
        'indicators.notAchieved': '2',
        'indicators.evaluated': '3',
        'indicators.percentage': '33.33 %',
      },
    ]);
  });

  it('lists every student with the score per indicator and marks not evaluated ones', () => {
    const { collections } = buildAnnex11RenderData(makeDto());

    expect(collections['students']).toEqual([
      {
        'students.number': '1',
        'students.code': 'EST-001',
        'students.name': 'Ana de prueba',
        'students.comment': 'Buen trabajo',
      },
      {
        'students.number': '2',
        'students.code': 'EST-002',
        'students.name': 'Beto de prueba',
        'students.comment': 'No evaluado (No entregó)',
      },
    ]);
    expect(collections['students[0].indicators']).toEqual([
      { 'students.score': '15.5' },
      { 'students.score': '10' },
    ]);
    expect(collections['students[1].indicators']).toEqual([
      { 'students.score': 'No evaluado' },
      { 'students.score': 'No evaluado' },
    ]);
  });

  it('keeps every variable filled when data is incomplete but valid', () => {
    const dto = makeDto({
      general: {
        attributeName: null,
        courseName: 'Programación',
        cycleAndCurriculum: 'Ciclo 3 · Currículo 2',
        evidence: 'Rúbrica',
        teacherName: null,
        semesterCode: '2026-I',
      },
      indicators: [
        {
          indicatorId: 'i-1',
          code: 'ID01',
          achievedCount: 0,
          notAchievedCount: 0,
          evaluatedCount: 0,
          percentage: null,
        },
      ],
      students: [],
    });

    const { scalars, collections } = buildAnnex11RenderData(dto);

    expect(scalars['attribute.name']).toBe('—');
    expect(scalars['teacher.name']).toBe('—');
    expect(collections['indicators']?.[0]?.['indicators.percentage']).toBe('—');
    expect(collections['students']).toEqual([]);
  });

  it('shows the indirect percentage once it exists', () => {
    const { scalars } = buildAnnex11RenderData(makeDto({ indirect: { percentage: 82.5 } }));

    expect(scalars['results.indirect']).toBe('82.5 %');
  });
});
