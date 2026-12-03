import { describe, expect, it } from 'vitest';
import { MinutesContribution } from '../entities/minutes-contribution.js';
import { Minutes } from '../entities/minutes.js';
import {
  InvalidMinutesDataError,
  MinutesExecutionClosedError,
  MinutesNotEditableError,
} from '../errors/index.js';
import { assertMinutesEditable } from './assert-minutes-editable.js';
import type { MinutesContent } from './minutes-content.js';
import {
  applyMinutesEdit,
  MAX_AGENDA_POINTS,
  MAX_CONTRIBUTIONS,
  type MinutesCatalogTarget,
} from './minutes-edit.js';

const NOW = new Date('2026-12-11T12:00:00.000Z');
const CONTENT: MinutesContent = {
  schemaVersion: 1,
  general: {
    sessionDate: '2026-12-10',
    startTime: '10:00',
    modality: 'IN_PERSON',
    meetingUrl: null,
    recordingUrl: null,
    convenedBy: 'Persona Convocante',
  },
  agenda: [{ number: 1, item: 'Punto original' }],
  attendees: [{ number: 1, name: 'Ana Prueba', role: 'Docente' }],
  results: [
    {
      surveyId: 'sv-1',
      surveyTitle: 'Encuesta',
      totalRespondents: 4,
      items: [],
    },
  ],
};

function buildMinutes(status: 'DRAFT' | 'IN_REVIEW' | 'SIGNED' | 'VOIDED' = 'DRAFT'): Minutes {
  return Minutes.restore({
    id: 'min-1',
    sessionId: 'sess-1',
    programId: 'prog-1',
    year: 2026,
    sequence: 1,
    number: 'AM-EPIS-01/2026',
    status,
    templateVersionId: 'tv-1',
    content: CONTENT,
    reviewSnapshot: null,
    returnComment: null,
    signature: null,
    correctedMinutesId: null,
    correctionReason: null,
    replacedByMinutesId: null,
    createdBy: 'user-1',
    createdAt: new Date('2026-12-10T10:00:00.000Z'),
    updatedAt: new Date('2026-12-10T10:00:00.000Z'),
  });
}

function buildContribution(
  overrides: Partial<Parameters<typeof MinutesContribution.create>[0]> = {},
): MinutesContribution {
  return MinutesContribution.create({
    id: 'c-1',
    minutesId: 'min-1',
    kind: 'OPEN_QUESTION',
    code: null,
    heading: '¿Qué mejorarías?',
    text: '1. Más prácticas',
    order: 1,
    createdBy: 'user-1',
    createdAt: new Date('2026-12-10T10:00:00.000Z'),
    ...overrides,
  });
}

const TARGETS: MinutesCatalogTarget[] = [
  { kind: 'OE', code: 'OEP1', title: 'Formar profesionales' },
  { kind: 'AG', code: 'AG-C01', title: 'Conocimientos de ingeniería' },
];

function apply(
  edit: Parameters<typeof applyMinutesEdit>[0]['edit'],
  existing = [buildContribution()],
  minutes = buildMinutes(),
) {
  let counter = 0;
  return applyMinutesEdit({
    minutes,
    existing,
    edit,
    targets: TARGETS,
    actorId: 'user-2',
    now: NOW,
    idGenerator: () => `new-${++counter}`,
  });
}

describe('assertMinutesEditable', () => {
  it('accepts a draft with open executions', () => {
    expect(() => assertMinutesEditable(buildMinutes(), ['IN_PROGRESS', 'PLANNED'])).not.toThrow();
  });

  it.each(['IN_REVIEW', 'SIGNED', 'VOIDED'] as const)(
    'rejects a minutes in status %s',
    (status) => {
      expect(() => assertMinutesEditable(buildMinutes(status), [])).toThrow(
        MinutesNotEditableError,
      );
    },
  );

  it.each(['CLOSED', 'VOIDED'])('rejects an execution in status %s', (status) => {
    expect(() => assertMinutesEditable(buildMinutes(), ['IN_PROGRESS', status])).toThrow(
      MinutesExecutionClosedError,
    );
  });
});

describe('Minutes.withAgenda', () => {
  it('replaces and renumbers the agenda and keeps general, attendees and results (CA2)', () => {
    const edited = buildMinutes().withAgenda(['Uno', 'Dos'], NOW);
    expect(edited.content.agenda).toEqual([
      { number: 1, item: 'Uno' },
      { number: 2, item: 'Dos' },
    ]);
    expect(edited.content.general).toBe(CONTENT.general);
    expect(edited.content.attendees).toBe(CONTENT.attendees);
    expect(edited.content.results).toBe(CONTENT.results);
    expect(edited.updatedAt).toEqual(NOW);
  });

  it('refuses to edit a minutes that is not a draft', () => {
    expect(() => buildMinutes('SIGNED').withAgenda([], NOW)).toThrow(MinutesNotEditableError);
  });
});

describe('applyMinutesEdit', () => {
  it('keeps results, attendees and general untouched', () => {
    const { minutes } = apply({
      agenda: ['  Nuevo punto  '],
      contributions: [{ id: 'c-1', text: 'Texto' }],
    });
    expect(minutes.content.agenda).toEqual([{ number: 1, item: 'Nuevo punto' }]);
    expect(minutes.content.results).toBe(CONTENT.results);
    expect(minutes.content.attendees).toBe(CONTENT.attendees);
    expect(minutes.content.general).toBe(CONTENT.general);
  });

  it('changes only the text of an existing contribution and keeps its identity', () => {
    const { contributions } = apply({
      agenda: [],
      contributions: [{ id: 'c-1', text: 'Texto corregido' }],
    });
    expect(contributions).toHaveLength(1);
    expect(contributions[0]).toMatchObject({
      id: 'c-1',
      kind: 'OPEN_QUESTION',
      code: null,
      heading: '¿Qué mejorarías?',
      text: 'Texto corregido',
      order: 1,
      createdBy: 'user-1',
    });
  });

  it('adds OE and AG contributions with the heading built from the catalog, in array order', () => {
    const { contributions } = apply({
      agenda: [],
      contributions: [
        { kind: 'OE', code: 'OEP1', text: 'Aporte al OE' },
        { id: 'c-1', text: 'x' },
        { kind: 'AG', code: 'AG-C01', text: '' },
      ],
    });
    expect(contributions.map((c) => [c.order, c.kind, c.code, c.heading])).toEqual([
      [1, 'OE', 'OEP1', 'OEP1 · Formar profesionales'],
      [2, 'OPEN_QUESTION', null, '¿Qué mejorarías?'],
      [3, 'AG', 'AG-C01', 'AG-C01 · Conocimientos de ingeniería'],
    ]);
    expect(contributions[0]).toMatchObject({ id: 'new-1', createdBy: 'user-2', createdAt: NOW });
  });

  it('removes an existing OE contribution that is omitted', () => {
    const oe = buildContribution({
      id: 'c-2',
      kind: 'OE',
      code: 'OEP1',
      heading: 'OEP1 · x',
      order: 2,
    });
    const { contributions } = apply({ agenda: [], contributions: [{ id: 'c-1', text: 'a' }] }, [
      buildContribution(),
      oe,
    ]);
    expect(contributions.map((c) => c.id)).toEqual(['c-1']);
  });

  it('accepts an empty agenda and no OE/AG contributions (incomplete but valid)', () => {
    const { minutes, contributions } = apply({
      agenda: [],
      contributions: [{ id: 'c-1', text: '' }],
    });
    expect(minutes.content.agenda).toEqual([]);
    expect(contributions).toHaveLength(1);
  });

  it('rejects removing an open-question contribution', () => {
    expect(() => apply({ agenda: [], contributions: [] })).toThrow(InvalidMinutesDataError);
  });

  it('rejects a contribution that does not belong to the minutes', () => {
    expect(() =>
      apply({
        agenda: [],
        contributions: [
          { id: 'c-1', text: 'a' },
          { id: 'other', text: 'b' },
        ],
      }),
    ).toThrow(/no pertenece a esta acta/);
  });

  it('rejects a repeated existing contribution', () => {
    expect(() =>
      apply({
        agenda: [],
        contributions: [
          { id: 'c-1', text: 'a' },
          { id: 'c-1', text: 'b' },
        ],
      }),
    ).toThrow(InvalidMinutesDataError);
  });

  it('rejects a code outside the catalog', () => {
    expect(() =>
      apply({
        agenda: [],
        contributions: [
          { id: 'c-1', text: 'a' },
          { kind: 'OE', code: 'OEP9', text: 'b' },
        ],
      }),
    ).toThrow(/no pertenece al catálogo vigente/);
  });

  it('rejects the same kind and code twice, new or existing', () => {
    expect(() =>
      apply({
        agenda: [],
        contributions: [
          { id: 'c-1', text: 'a' },
          { kind: 'OE', code: 'OEP1', text: 'b' },
          { kind: 'OE', code: 'OEP1', text: 'c' },
        ],
      }),
    ).toThrow(/Ya existe un aporte/);
    const oe = buildContribution({
      id: 'c-2',
      kind: 'OE',
      code: 'OEP1',
      heading: 'OEP1 · x',
      order: 2,
    });
    expect(() =>
      apply(
        {
          agenda: [],
          contributions: [
            { id: 'c-1', text: 'a' },
            { id: 'c-2', text: 'b' },
            { kind: 'OE', code: 'OEP1', text: 'c' },
          ],
        },
        [buildContribution(), oe],
      ),
    ).toThrow(/Ya existe un aporte/);
  });

  it('rejects blank, too long and too many agenda points', () => {
    const base = { contributions: [{ id: 'c-1', text: '' }] };
    expect(() => apply({ ...base, agenda: ['   '] })).toThrow(InvalidMinutesDataError);
    expect(() => apply({ ...base, agenda: ['x'.repeat(501)] })).toThrow(InvalidMinutesDataError);
    expect(() =>
      apply({ ...base, agenda: Array.from({ length: MAX_AGENDA_POINTS + 1 }, () => 'p') }),
    ).toThrow(InvalidMinutesDataError);
  });

  it('rejects a contribution text above the limit and too many contributions', () => {
    expect(() =>
      apply({ agenda: [], contributions: [{ id: 'c-1', text: 'x'.repeat(20_001) }] }),
    ).toThrow(InvalidMinutesDataError);
    const many = Array.from({ length: MAX_CONTRIBUTIONS + 1 }, () => ({ id: 'c-1', text: '' }));
    expect(() => apply({ agenda: [], contributions: many })).toThrow(/más de 200 aportes/);
  });

  it('refuses to edit a minutes that is not a draft', () => {
    expect(() =>
      apply(
        { agenda: [], contributions: [{ id: 'c-1', text: '' }] },
        [buildContribution()],
        buildMinutes('SIGNED'),
      ),
    ).toThrow(MinutesNotEditableError);
  });
});
