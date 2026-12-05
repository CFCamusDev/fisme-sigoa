import type { MinutesDto } from '@sigoa/shared';

/** Acta ficticia válida según `minutesDtoSchema` (sin datos reales). */
export function makeMinutes(overrides: Partial<MinutesDto> = {}): MinutesDto {
  return {
    id: 'min-1',
    sessionId: 'sess-1',
    number: 'AM-EPIS-01/2026',
    year: 2026,
    sequence: 1,
    status: 'DRAFT',
    templateVersion: {
      id: 'tv-1',
      number: 2,
      templateCode: 'ACTA',
      templateName: 'Acta de sesión',
    },
    correctedMinutesId: null,
    correctionReason: null,
    replacedByMinutesId: null,
    content: {
      schemaVersion: 1,
      general: {
        sessionDate: '2026-12-10',
        startTime: '10:00',
        modality: 'IN_PERSON',
        meetingUrl: null,
        recordingUrl: null,
        convenedBy: 'Persona Convocante',
      },
      agenda: [
        { number: 1, item: 'Proceso: Revisión OE 2026 (6.1.3 Revisar OE (cada 3 años))' },
        { number: 2, item: 'Resultados de la encuesta: Encuesta de OE' },
      ],
      attendees: [{ number: 1, name: 'Ana Prueba', role: 'Docente' }],
      results: [],
    },
    reviewSnapshot: null,
    returnComment: null,
    signature: null,
    contributions: [
      {
        id: 'c-1',
        kind: 'OPEN_QUESTION',
        code: 'oq-1',
        heading: '¿Qué mejorarías?',
        text: '1. Más prácticas',
        order: 1,
      },
    ],
    contributionTargets: [
      { kind: 'OE', code: 'OEP1', title: 'Formar profesionales' },
      { kind: 'AG', code: 'AG-C01', title: 'Conocimientos de ingeniería' },
    ],
    submitBlockers: [],
    createdById: 'user-1',
    createdAt: '2026-12-11T10:00:00.000Z',
    updatedAt: '2026-12-11T10:30:00.000Z',
    ...overrides,
  };
}
