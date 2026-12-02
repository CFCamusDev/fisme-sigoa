import { describe, expect, it } from 'vitest';
import type {
  ParticipationList,
  ParticipationMinutes,
  ParticipationSession,
  ParticipationSurvey,
} from '../ports/stakeholder-history-reader.js';
import { groupStakeholderHistoryByYear } from './group-stakeholder-history-by-year.js';

function list(listId: string, year: number, type: ParticipationList['type'] = 'GRADUATE') {
  return { listId, type, year, studyPlanNumber: null, version: null, position: null };
}

function session(sessionId: string, date: string, startTime = '10:00'): ParticipationSession {
  return {
    sessionId,
    sessionDate: new Date(`${date}T00:00:00.000Z`),
    startTime,
    modality: 'VIRTUAL',
    stakeholderType: 'GRADUATE',
    position: null,
  };
}

function survey(surveyId: string, sessionId: string, date: string): ParticipationSurvey {
  return {
    surveyId,
    title: `Encuesta ${surveyId}`,
    sessionId,
    sessionDate: new Date(`${date}T00:00:00.000Z`),
    submittedAt: new Date(`${date}T15:00:00.000Z`),
    channel: 'INVITATION',
  };
}

function minutes(minutesId: string, sessionId: string, date: string): ParticipationMinutes {
  return {
    minutesId,
    number: `AM-EPIS-${minutesId}`,
    sessionId,
    sessionDate: new Date(`${date}T00:00:00.000Z`),
    status: 'SIGNED',
  };
}

describe('groupStakeholderHistoryByYear (HU-024, T-024-01, CA1)', () => {
  it('groups lists, sessions, surveys and minutes by year, newest first', () => {
    const result = groupStakeholderHistoryByYear({
      lists: [list('l-2026', 2026), list('l-2027', 2027)],
      sessions: [session('s-2026', '2026-05-10'), session('s-2027', '2027-04-02')],
      surveys: [
        survey('sv-2026', 's-2026', '2026-05-10'),
        survey('sv-2027', 's-2027', '2027-04-02'),
      ],
      minutes: [minutes('m-2027', 's-2027', '2027-04-02')],
    });

    expect(result.map((group) => group.year)).toEqual([2027, 2026]);
    expect(result[0]?.lists.map((item) => item.listId)).toEqual(['l-2027']);
    expect(result[0]?.sessions.map((item) => item.sessionId)).toEqual(['s-2027']);
    expect(result[0]?.surveys.map((item) => item.surveyId)).toEqual(['sv-2027']);
    expect(result[0]?.minutes.map((item) => item.minutesId)).toEqual(['m-2027']);
    expect(result[1]?.minutes).toEqual([]);
    expect(result[1]?.surveys.map((item) => item.surveyId)).toEqual(['sv-2026']);
  });

  it('uses the UTC year of the session date at the year boundary', () => {
    const result = groupStakeholderHistoryByYear({
      lists: [],
      sessions: [session('s-a', '2026-12-31'), session('s-b', '2027-01-01')],
      surveys: [],
      minutes: [],
    });

    expect(result.map((group) => [group.year, group.sessions[0]?.sessionId])).toEqual([
      [2027, 's-b'],
      [2026, 's-a'],
    ]);
  });

  it('drops duplicates and orders items inside a year', () => {
    const result = groupStakeholderHistoryByYear({
      lists: [
        list('l-b', 2026, 'TEACHER'),
        list('l-a', 2026, 'EMPLOYER'),
        list('l-a', 2026, 'EMPLOYER'),
      ],
      sessions: [
        session('s-late', '2026-06-01', '15:00'),
        session('s-early', '2026-03-01'),
        session('s-early', '2026-03-01'),
      ],
      surveys: [],
      minutes: [],
    });

    expect(result).toHaveLength(1);
    expect(result[0]?.lists.map((item) => item.listId)).toEqual(['l-a', 'l-b']);
    expect(result[0]?.sessions.map((item) => item.sessionId)).toEqual(['s-early', 's-late']);
  });

  it('returns no years when there is no participation', () => {
    expect(
      groupStakeholderHistoryByYear({ lists: [], sessions: [], surveys: [], minutes: [] }),
    ).toEqual([]);
  });
});
