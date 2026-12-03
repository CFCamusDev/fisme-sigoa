import { describe, expect, it } from 'vitest';
import { MinutesExecutionClosedError } from '../errors/minutes-execution-closed-error.js';
import { MinutesSurveysNotClosedError } from '../errors/minutes-surveys-not-closed-error.js';
import type { MinutesSource } from '../ports/minutes-source-reader.js';
import { assertMinutesGenerable } from './assert-minutes-generable.js';

function buildSource(overrides: Partial<MinutesSource> = {}): MinutesSource {
  return {
    sessionId: 'sess-1',
    session: {
      sessionDate: new Date('2026-12-10T00:00:00.000Z'),
      startTime: '10:00',
      modality: 'IN_PERSON',
      meetingUrl: null,
      recordingUrl: null,
      convenedBy: 'Persona Convocante',
    },
    executions: [
      {
        programId: 'p-1',
        programCode: 'EPIS',
        processType: 'P613',
        name: 'Revisión',
        status: 'IN_PROGRESS',
      },
    ],
    attendees: [],
    surveys: [
      {
        surveyId: 'sv-1',
        title: 'Encuesta',
        status: 'CLOSED',
        result: { totalRespondents: 3, items: [], openAnswers: [] },
      },
    ],
    ...overrides,
  };
}

describe('assertMinutesGenerable', () => {
  it('accepts a session with closed surveys and open executions', () => {
    expect(() => assertMinutesGenerable(buildSource())).not.toThrow();
  });

  it.each(['CLOSED', 'VOIDED'] as const)('rejects an execution in status %s', (status) => {
    const source = buildSource();
    const [execution] = source.executions;
    expect(() =>
      assertMinutesGenerable({ ...source, executions: [{ ...execution!, status }] }),
    ).toThrow(MinutesExecutionClosedError);
  });

  it('rejects a session without surveys', () => {
    expect(() => assertMinutesGenerable(buildSource({ surveys: [] }))).toThrow(
      MinutesSurveysNotClosedError,
    );
  });

  it.each(['DRAFT', 'PUBLISHED'] as const)('rejects a survey in status %s', (status) => {
    const source = buildSource();
    const [survey] = source.surveys;
    expect(() =>
      assertMinutesGenerable({
        ...source,
        surveys: [survey!, { ...survey!, surveyId: 's2', status }],
      }),
    ).toThrow(MinutesSurveysNotClosedError);
  });

  it('rejects a closed survey without a stored result', () => {
    const source = buildSource();
    const [survey] = source.surveys;
    expect(() =>
      assertMinutesGenerable({ ...source, surveys: [{ ...survey!, result: null }] }),
    ).toThrow(MinutesSurveysNotClosedError);
  });
});
