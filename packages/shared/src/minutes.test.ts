import { describe, expect, it } from 'vitest';
import {
  generateMinutesBodySchema,
  minutesDtoSchema,
  minutesQuerySchema,
  minutesStatusSchema,
} from './minutes.js';

function buildDto(overrides: Record<string, unknown> = {}) {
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
      agenda: [{ number: 1, item: 'Proceso: Revisión' }],
      attendees: [{ number: 1, name: 'Ana Prueba', role: null }],
      results: [],
    },
    contributions: [],
    createdById: 'user-1',
    createdAt: '2026-12-11T10:00:00.000Z',
    ...overrides,
  };
}

describe('minutes contracts', () => {
  it('accepts a complete minutes dto', () => {
    const dto = buildDto({
      contributions: [
        {
          id: 'c-1',
          kind: 'OPEN_QUESTION',
          code: null,
          heading: '¿Qué mejorarías?',
          text: '1. Más',
          order: 1,
        },
      ],
    });

    expect(minutesDtoSchema.safeParse(dto).success).toBe(true);
  });

  it('accepts an incomplete but valid dto: no links, no role and no contributions', () => {
    const parsed = minutesDtoSchema.safeParse(buildDto());

    expect(parsed.success).toBe(true);
    expect(parsed.data?.contributions).toEqual([]);
    expect(parsed.data?.content.general.meetingUrl).toBeNull();
    expect(parsed.data?.content.attendees[0]?.role).toBeNull();
  });

  it('rejects unknown fields', () => {
    expect(minutesDtoSchema.safeParse(buildDto({ extra: true })).success).toBe(false);
    expect(
      minutesDtoSchema.safeParse(
        buildDto({
          templateVersion: { id: 'tv', number: 1, templateCode: 'A', templateName: 'B', x: 1 },
        }),
      ).success,
    ).toBe(false);
  });

  it('rejects an invalid status and a status in lower case', () => {
    expect(minutesDtoSchema.safeParse(buildDto({ status: 'OPEN' })).success).toBe(false);
    expect(minutesStatusSchema.safeParse('draft').success).toBe(false);
    expect(minutesStatusSchema.safeParse('VOIDED').success).toBe(true);
  });

  it('rejects an identifier longer than 64 characters', () => {
    expect(minutesDtoSchema.safeParse(buildDto({ id: 'a'.repeat(65) })).success).toBe(false);
    expect(minutesDtoSchema.safeParse(buildDto({ id: 'a'.repeat(64) })).success).toBe(true);
  });

  it('rejects a sequence below 1 and a non-iso creation date', () => {
    expect(minutesDtoSchema.safeParse(buildDto({ sequence: 0 })).success).toBe(false);
    expect(minutesDtoSchema.safeParse(buildDto({ createdAt: '10/12/2026' })).success).toBe(false);
  });

  it('only accepts an empty body and an empty query', () => {
    expect(generateMinutesBodySchema.safeParse({}).success).toBe(true);
    expect(generateMinutesBodySchema.safeParse({ x: 1 }).success).toBe(false);
    expect(minutesQuerySchema.safeParse({}).success).toBe(true);
    expect(minutesQuerySchema.safeParse({ page: '1' }).success).toBe(false);
  });
});
