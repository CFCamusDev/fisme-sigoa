import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { Minutes } from '../entities/minutes.js';
import { MinutesContribution } from '../entities/minutes-contribution.js';
import { MinutesNumber } from '../value-objects/minutes-number.js';
import { buildMinutesRenderData } from './build-minutes-render-data.js';

const NOW = new Date('2026-12-10T15:00:00.000Z');

function createBaseMinutes(
  overrides: {
    modality?: 'VIRTUAL' | 'IN_PERSON' | 'HYBRID';
    meetingUrl?: string | null;
    recordingUrl?: string | null;
    withReviewSnapshot?: boolean;
  } = {},
): Minutes {
  const minutes = Minutes.createDraft({
    id: 'min-1',
    sessionId: 'sess-1',
    programId: 'prog-1',
    number: MinutesNumber.of({ programCode: 'EPIS', year: 2026, sequence: 1 }),
    templateVersionId: 'tv-acta-1',
    content: {
      schemaVersion: 1,
      general: {
        sessionDate: '2026-12-10',
        startTime: '10:00',
        modality: overrides.modality ?? 'VIRTUAL',
        meetingUrl:
          overrides.meetingUrl === undefined ? 'https://meet.example.test/1' : overrides.meetingUrl,
        recordingUrl:
          overrides.recordingUrl === undefined
            ? 'https://rec.example.test/1'
            : overrides.recordingUrl,
        convenedBy: 'Dirección EPIS',
      },
      agenda: [
        { number: 1, item: 'Revisión de resultados de encuestas' },
        { number: 2, item: 'Acuerdos de mejora' },
      ],
      attendees: [
        { number: 1, name: 'Ana Prueba', role: 'Presidente' },
        { number: 2, name: 'Luis Ejemplo', role: null },
      ],
      results: [
        {
          surveyId: 'surv-1',
          surveyTitle: 'Encuesta Empleadores',
          totalRespondents: 20,
          items: [
            {
              questionId: 'q-1',
              sectionId: 'sec-1',
              sectionTitle: 'Objetivos Educacionales',
              kind: 'OE',
              code: 'OEP1',
              statement: 'Se desempeña con ética profesional',
              answered: 20,
              unanswered: 0,
              hasResponses: true,
              levels: [
                {
                  scaleLevelId: 'lvl-1',
                  label: 'Alto',
                  value: 4,
                  count: 9,
                  percentage: 45,
                },
                {
                  scaleLevelId: 'lvl-2',
                  label: 'Medio',
                  value: 3,
                  count: 11,
                  percentage: 55,
                },
              ],
            },
          ],
        },
      ],
    },
    createdBy: 'user-1',
    createdAt: NOW,
  });

  if (overrides.withReviewSnapshot) {
    return minutes.submitForReview(
      {
        committeeId: 'com-1',
        signers: [
          {
            memberId: 'mem-1',
            fullName: 'Ana Prueba',
            degree: 'Dra.',
            position: 'PRESIDENT',
            userId: 'user-1',
          },
          {
            memberId: 'mem-2',
            fullName: 'Luis Ejemplo',
            degree: null,
            position: 'MEMBER',
            userId: 'user-2',
          },
        ],
      },
      NOW,
    );
  }

  return minutes;
}

describe('buildMinutesRenderData (HU-047)', () => {
  it('maps scalars, collections and review signers with es-PE formatting', () => {
    const minutes = createBaseMinutes({ withReviewSnapshot: true });
    const contributions = [
      MinutesContribution.create({
        id: 'c-2',
        minutesId: 'min-1',
        kind: 'OPEN_QUESTION',
        code: null,
        heading: '¿Qué mejorarías?',
        text: 'Más prácticas preprofesionales',
        order: 2,
        createdBy: 'user-1',
        createdAt: NOW,
      }),
      MinutesContribution.create({
        id: 'c-1',
        minutesId: 'min-1',
        kind: 'OE',
        code: 'OEP1',
        heading: 'OEP1 — Ética',
        text: 'Se mantiene vigente',
        order: 1,
        createdBy: 'user-1',
        createdAt: NOW,
      }),
    ];

    const data = buildMinutesRenderData(minutes, contributions);

    expect(data.scalars).toEqual({
      'minutes.number': 'AM-EPIS-01/2026',
      'minutes.convenedBy': 'Dirección EPIS',
      'minutes.dateTime': '10/12/2026 10:00',
      'minutes.modality': 'Virtual',
      'minutes.meetingUrl': 'https://meet.example.test/1',
      'minutes.recordingUrl': 'https://rec.example.test/1',
    });

    expect(data.collections.agenda).toEqual([
      { number: '1', item: 'Revisión de resultados de encuestas' },
      { number: '2', item: 'Acuerdos de mejora' },
    ]);
    expect(data.collections.attendees).toEqual([
      { number: '1', name: 'Ana Prueba', role: 'Presidente' },
      { number: '2', name: 'Luis Ejemplo', role: '—' },
    ]);
    expect(data.collections.results).toEqual([
      {
        code: 'OEP1',
        statement: 'Se desempeña con ética profesional',
        levels: 'Alto: 45.0 % · Medio: 55.0 %',
        total: '20',
      },
    ]);
    expect(data.collections.contributions).toEqual([
      { code: 'OEP1', text: 'Se mantiene vigente' },
      { code: '—', text: '¿Qué mejorarías?: Más prácticas preprofesionales' },
    ]);
    expect(data.collections.evidence).toEqual([]);
    expect(data.collections.signers).toEqual([
      { name: 'Dra. Ana Prueba', role: 'Presidente del Comité de Calidad' },
      { name: 'Luis Ejemplo', role: 'Miembro del Comité de Calidad' },
    ]);
  });

  it('handles an incomplete draft minutes without signers, contributions or links', () => {
    const minutes = createBaseMinutes({
      modality: 'IN_PERSON',
      meetingUrl: null,
      recordingUrl: null,
      withReviewSnapshot: false,
    });

    const data = buildMinutesRenderData(minutes, []);

    expect(data.scalars['minutes.modality']).toBe('Presencial');
    expect(data.scalars['minutes.meetingUrl']).toBe('—');
    expect(data.scalars['minutes.recordingUrl']).toBe('—');
    expect(data.collections.contributions).toEqual([]);
    expect(data.collections.signers).toEqual([]);
    expect(data.collections.evidence).toEqual([]);
  });

  it('builds the render data within the time budget with 300 rows', () => {
    const items = Array.from({ length: 300 }, (_, index) => ({
      questionId: `q-${index}`,
      sectionId: 'sec-1',
      sectionTitle: 'Atributos',
      kind: 'AG' as const,
      code: `AG-C${String(index + 1).padStart(2, '0')}`,
      statement: `Enunciado ${index + 1}`,
      answered: 15,
      unanswered: 2,
      hasResponses: true,
      levels: [
        { scaleLevelId: 'l-1', label: 'Alto', value: 4, count: 10, percentage: 66.7 },
        { scaleLevelId: 'l-2', label: 'Bajo', value: 1, count: 5, percentage: 33.3 },
      ],
    }));

    const minutes = Minutes.createDraft({
      id: 'min-300',
      sessionId: 'sess-300',
      programId: 'prog-1',
      number: MinutesNumber.of({ programCode: 'EPIS', year: 2026, sequence: 2 }),
      templateVersionId: 'tv-acta-1',
      content: {
        schemaVersion: 1,
        general: {
          sessionDate: '2026-12-10',
          startTime: '10:00',
          modality: 'HYBRID',
          meetingUrl: null,
          recordingUrl: null,
          convenedBy: 'Dirección EPIS',
        },
        agenda: [{ number: 1, item: 'Agenda' }],
        attendees: [{ number: 1, name: 'Ana Prueba', role: null }],
        results: [
          {
            surveyId: 'surv-300',
            surveyTitle: 'Encuesta masiva',
            totalRespondents: 17,
            items,
          },
        ],
      },
      createdBy: 'user-1',
      createdAt: NOW,
    });

    const start = performance.now();
    const data = buildMinutesRenderData(minutes, []);
    const elapsedMs = performance.now() - start;

    expect(data.collections.results).toHaveLength(300);
    expect(data.scalars['minutes.modality']).toBe('Híbrida');
    expect(elapsedMs).toBeLessThan(500);
  });
});
