import type { SurveyResultItem } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { MinutesProgramMismatchError } from '../errors/minutes-program-mismatch-error.js';
import { MinutesWithoutExecutionsError } from '../errors/minutes-without-executions-error.js';
import { assembleMinutes, type MinutesAssemblerSource } from './minutes-assembler.js';

const item: SurveyResultItem = {
  questionId: 'q-1',
  sectionId: 's-1',
  sectionTitle: 'Objetivos',
  kind: 'OE',
  code: 'OEP1',
  statement: 'Enunciado de prueba',
  answered: 4,
  unanswered: 0,
  hasResponses: true,
  levels: [
    { scaleLevelId: 'l-1', label: 'Alto', value: 2, count: 3, percentage: 75 },
    { scaleLevelId: 'l-2', label: 'Bajo', value: 1, count: 1, percentage: 25 },
  ],
};

function buildSource(overrides: Partial<MinutesAssemblerSource> = {}): MinutesAssemblerSource {
  return {
    session: {
      sessionDate: new Date('2026-12-10T00:00:00.000Z'),
      startTime: '10:00',
      modality: 'HYBRID',
      meetingUrl: 'https://meet.example.test/sala',
      recordingUrl: null,
      convenedBy: 'Persona Convocante',
    },
    executions: [
      { programId: 'prog-1', label: 'Revisión de OE 2026' },
      { programId: 'prog-1', label: 'Medición de OE 2026' },
    ],
    attendees: [
      { name: 'Ana Prueba', role: 'Empleador' },
      { name: 'Luis Prueba', role: null },
    ],
    surveys: [
      {
        surveyId: 'sv-1',
        title: 'Encuesta de OE',
        totalRespondents: 4,
        items: [item],
        openAnswers: [
          {
            questionId: 'oq-1',
            sectionTitle: 'Preguntas abiertas',
            questionText: '¿Qué mejorarías?',
            answers: ['Más prácticas', '  ', 'Más proyectos'],
          },
          {
            questionId: 'oq-2',
            sectionTitle: 'Preguntas abiertas',
            questionText: '¿Qué tendencias ves?',
            answers: [],
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe('assembleMinutes', () => {
  it('builds general info, agenda, attendees, results and contributions from the session sources', () => {
    const result = assembleMinutes(buildSource());

    expect(result.programId).toBe('prog-1');
    expect(result.content.schemaVersion).toBe(1);
    expect(result.content.general).toEqual({
      sessionDate: '2026-12-10',
      startTime: '10:00',
      modality: 'HYBRID',
      meetingUrl: 'https://meet.example.test/sala',
      recordingUrl: null,
      convenedBy: 'Persona Convocante',
    });
    expect(result.content.agenda).toEqual([
      { number: 1, item: 'Proceso: Revisión de OE 2026' },
      { number: 2, item: 'Proceso: Medición de OE 2026' },
      { number: 3, item: 'Resultados de la encuesta: Encuesta de OE' },
    ]);
    expect(result.content.attendees).toEqual([
      { number: 1, name: 'Ana Prueba', role: 'Empleador' },
      { number: 2, name: 'Luis Prueba', role: null },
    ]);
    expect(result.content.results).toEqual([
      { surveyId: 'sv-1', surveyTitle: 'Encuesta de OE', totalRespondents: 4, items: [item] },
    ]);
    expect(result.contributions).toEqual([
      {
        kind: 'OPEN_QUESTION',
        code: null,
        heading: '¿Qué mejorarías?',
        text: '1. Más prácticas\n2. Más proyectos',
        order: 1,
      },
    ]);
  });

  it('skips an open question without answers and numbers the remaining contributions in order', () => {
    const base = buildSource();
    const [survey] = base.surveys;
    const result = assembleMinutes({
      ...base,
      surveys: [
        {
          ...survey!,
          openAnswers: [
            { questionId: 'a', sectionTitle: 'x', questionText: 'Vacía', answers: [' '] },
            { questionId: 'b', sectionTitle: 'x', questionText: 'Primera', answers: ['uno'] },
            { questionId: 'c', sectionTitle: 'x', questionText: 'Segunda', answers: ['dos'] },
          ],
        },
      ],
    });

    expect(result.contributions.map((c) => [c.order, c.heading])).toEqual([
      [1, 'Primera'],
      [2, 'Segunda'],
    ]);
  });

  it('returns no contributions and an empty attendee list when there is nothing to show', () => {
    const result = assembleMinutes(buildSource({ attendees: [], surveys: [] }));

    expect(result.contributions).toEqual([]);
    expect(result.content.attendees).toEqual([]);
    expect(result.content.results).toEqual([]);
    expect(result.content.agenda).toHaveLength(2);
  });

  it('lists a repeated process label only once in the agenda', () => {
    const result = assembleMinutes(
      buildSource({
        surveys: [],
        executions: [
          { programId: 'prog-1', label: 'Revisión de OE 2026' },
          { programId: 'prog-1', label: 'Revisión de OE 2026' },
        ],
      }),
    );

    expect(result.content.agenda).toEqual([{ number: 1, item: 'Proceso: Revisión de OE 2026' }]);
  });

  it('rejects processes from different programs', () => {
    expect(() =>
      assembleMinutes(
        buildSource({
          executions: [
            { programId: 'prog-1', label: 'A' },
            { programId: 'prog-2', label: 'B' },
          ],
        }),
      ),
    ).toThrow(MinutesProgramMismatchError);
  });

  it('rejects a session without linked processes', () => {
    expect(() => assembleMinutes(buildSource({ executions: [] }))).toThrow(
      MinutesWithoutExecutionsError,
    );
  });

  it('adds early close only below the minimum', () => {
    const result = assembleMinutes(
      buildSource({
        surveys: [
          {
            surveyId: 'sv-0',
            title: 'Sin respuestas',
            status: 'CLOSED',
            minParticipation: 3,
            closeReason: '  Ventana vencida  ',
            totalRespondents: 0,
            items: [],
            openAnswers: [],
          },
          {
            surveyId: 'sv-1',
            title: 'Una respuesta',
            status: 'CLOSED',
            minParticipation: 3,
            closeReason: null,
            totalRespondents: 1,
            items: [item],
            openAnswers: [],
          },
          {
            surveyId: 'sv-3',
            title: 'Mínimo completo',
            status: 'CLOSED',
            minParticipation: 3,
            closeReason: null,
            totalRespondents: 3,
            items: [item],
            openAnswers: [],
          },
        ],
      }),
    );

    expect(result.content.results[0]?.earlyClose).toEqual({
      minRequired: 3,
      reason: 'Ventana vencida',
    });
    expect(result.content.results[1]?.earlyClose).toEqual({
      minRequired: 3,
      reason: null,
    });
    expect(result.content.results[2]?.earlyClose).toBeUndefined();
  });
});
