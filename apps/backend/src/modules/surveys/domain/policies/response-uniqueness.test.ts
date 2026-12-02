import { describe, expect, it } from 'vitest';
import type { SurveyResponse } from '../entities/survey-response.js';
import { AlreadyAnsweredError } from '../errors/already-answered-error.js';
import { assertNoPriorResponse } from './response-uniqueness.js';

function makeResponse(overrides: Partial<SurveyResponse> = {}): SurveyResponse {
  return {
    id: 'resp-1',
    surveyId: 'survey-1',
    listMemberId: 'member-1',
    channel: 'INVITATION',
    invitationId: 'inv-1',
    respondentName: null,
    respondentPosition: null,
    declarationAccepted: true,
    submittedAt: new Date('2026-12-02T12:00:00.000Z'),
    createdAt: new Date('2026-12-02T12:00:00.000Z'),
    ...overrides,
  };
}

describe('response uniqueness policy (HU-038, T-038-20)', () => {
  it('allows the first response when no prior response exists', () => {
    expect(() => assertNoPriorResponse(null)).not.toThrow();
    expect(() => assertNoPriorResponse(undefined)).not.toThrow();
  });

  it('rejects a second response for the same survey and member regardless of channel', () => {
    const viaInvitation = makeResponse({ channel: 'INVITATION', invitationId: 'inv-1' });
    const viaSessionLink = makeResponse({
      id: 'resp-2',
      channel: 'SESSION_LINK',
      invitationId: null,
      respondentName: 'Lucía Paredes',
      respondentPosition: 'Egresada',
    });

    expect(() => assertNoPriorResponse(viaInvitation)).toThrow(AlreadyAnsweredError);
    expect(() => assertNoPriorResponse(viaSessionLink)).toThrow(AlreadyAnsweredError);
    expect(() => assertNoPriorResponse(viaInvitation)).toThrow('Ya registramos tu respuesta');
  });

  it('keeps independent eligibility when querying for another member or another survey', () => {
    const existing = [makeResponse({ surveyId: 'survey-1', listMemberId: 'member-1' })];

    const findExisting = (surveyId: string, listMemberId: string) =>
      existing.find((item) => item.surveyId === surveyId && item.listMemberId === listMemberId) ??
      null;

    expect(() => assertNoPriorResponse(findExisting('survey-1', 'member-2'))).not.toThrow();
    expect(() => assertNoPriorResponse(findExisting('survey-2', 'member-1'))).not.toThrow();
    expect(() => assertNoPriorResponse(findExisting('survey-1', 'member-1'))).toThrow(
      AlreadyAnsweredError,
    );
  });
});
