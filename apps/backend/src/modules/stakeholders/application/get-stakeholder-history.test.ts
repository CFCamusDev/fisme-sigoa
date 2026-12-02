import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import { Stakeholder } from '../domain/entities/stakeholder.js';
import { StakeholderNotFoundError } from '../domain/errors/stakeholder-not-found-error.js';
import type { StakeholderHistoryReader } from '../domain/ports/stakeholder-history-reader.js';
import type { StakeholderLookup } from '../domain/ports/stakeholder-lookup.js';
import type { StakeholderPermissionChecker } from '../domain/ports/stakeholder-permission-checker.js';
import { GetStakeholderHistoryUseCase } from './get-stakeholder-history.js';

const NOW = new Date('2026-11-16T10:00:00.000Z');

function makePerson(): Stakeholder {
  return Stakeholder.register({
    id: 'stk-1',
    kind: 'PERSON',
    fullName: 'Maria Lopez',
    dni: '45678912',
    actorId: 'user-1',
    now: NOW,
  });
}

const EMPTY = { lists: [], sessions: [], surveys: [], minutes: [] } as const;

describe('GetStakeholderHistoryUseCase (HU-024, T-024-07, CA1)', () => {
  let stakeholderLookup: MockProxy<StakeholderLookup>;
  let historyReader: MockProxy<StakeholderHistoryReader>;
  let permissionChecker: MockProxy<StakeholderPermissionChecker>;
  let useCase: GetStakeholderHistoryUseCase;

  beforeEach(() => {
    stakeholderLookup = mock<StakeholderLookup>();
    historyReader = mock<StakeholderHistoryReader>();
    permissionChecker = mock<StakeholderPermissionChecker>();
    useCase = new GetStakeholderHistoryUseCase({
      stakeholderLookup,
      historyReader,
      permissionChecker,
    });
  });

  it('denies the action without constituyente.ver and reads nothing', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({ actorId: 'user-2', stakeholderId: 'stk-1' }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'user-2',
      permission: 'constituyente.ver',
      scope: 'GLOBAL',
    });
    expect(stakeholderLookup.findByIds).not.toHaveBeenCalled();
    expect(historyReader.findParticipation).not.toHaveBeenCalled();
  });

  it('throws not found when the stakeholder does not exist', async () => {
    stakeholderLookup.findByIds.mockResolvedValue([]);

    await expect(
      useCase.execute({ actorId: 'user-2', stakeholderId: 'missing' }),
    ).rejects.toBeInstanceOf(StakeholderNotFoundError);

    expect(historyReader.findParticipation).not.toHaveBeenCalled();
  });

  it('returns the stakeholder with its participation grouped by year', async () => {
    stakeholderLookup.findByIds.mockResolvedValue([makePerson()]);
    historyReader.findParticipation.mockResolvedValue({
      lists: [
        {
          listId: 'l-2026',
          type: 'GRADUATE',
          year: 2026,
          studyPlanNumber: null,
          version: null,
          position: null,
        },
        {
          listId: 'l-2027',
          type: 'GRADUATE',
          year: 2027,
          studyPlanNumber: '2024-II',
          version: 'v1',
          position: 'Ingeniero',
        },
      ],
      sessions: [
        {
          sessionId: 's-2027',
          sessionDate: new Date('2027-04-02T00:00:00.000Z'),
          startTime: '11:00',
          modality: 'VIRTUAL',
          stakeholderType: 'GRADUATE',
          position: null,
        },
      ],
      surveys: [
        {
          surveyId: 'sv-2026',
          title: 'Encuesta 2026',
          sessionId: 's-2026',
          sessionDate: new Date('2026-05-10T00:00:00.000Z'),
          submittedAt: new Date('2026-05-11T15:00:00.000Z'),
          channel: 'INVITATION',
        },
      ],
      minutes: [
        {
          minutesId: 'm-2027',
          number: 'AM-EPIS-01/2027',
          sessionId: 's-2027',
          sessionDate: new Date('2027-04-02T00:00:00.000Z'),
          status: 'SIGNED',
        },
      ],
    });

    const result = await useCase.execute({ actorId: 'user-2', stakeholderId: 'stk-1' });

    expect(result.stakeholder).toMatchObject({ id: 'stk-1', fullName: 'Maria Lopez' });
    expect(result.years.map((year) => year.year)).toEqual([2027, 2026]);
    expect(result.years[0]).toMatchObject({
      lists: [{ listId: 'l-2027', studyPlanNumber: '2024-II', position: 'Ingeniero' }],
      sessions: [{ sessionId: 's-2027', sessionDate: '2027-04-02', startTime: '11:00' }],
      surveys: [],
      minutes: [{ minutesId: 'm-2027', number: 'AM-EPIS-01/2027', status: 'SIGNED' }],
    });
    expect(result.years[1]?.surveys).toEqual([
      {
        surveyId: 'sv-2026',
        title: 'Encuesta 2026',
        sessionId: 's-2026',
        sessionDate: '2026-05-10',
        submittedAt: '2026-05-11T15:00:00.000Z',
        channel: 'INVITATION',
      },
    ]);
  });

  it('returns an empty history for a stakeholder without participation', async () => {
    stakeholderLookup.findByIds.mockResolvedValue([makePerson()]);
    historyReader.findParticipation.mockResolvedValue(EMPTY);

    const result = await useCase.execute({ actorId: 'user-2', stakeholderId: 'stk-1' });

    expect(result.years).toEqual([]);
    expect(historyReader.findParticipation).toHaveBeenCalledWith('stk-1');
  });

  it('still returns the history of a voided stakeholder', async () => {
    const voided = makePerson().void({
      reason: 'Registro duplicado por error de carga',
      actorId: 'user-1',
      now: NOW,
    });
    stakeholderLookup.findByIds.mockResolvedValue([voided]);
    historyReader.findParticipation.mockResolvedValue(EMPTY);

    const result = await useCase.execute({ actorId: 'user-2', stakeholderId: 'stk-1' });

    expect(result.stakeholder.status).toBe('VOIDED');
    expect(result.stakeholder.voidReason).toBe('Registro duplicado por error de carga');
  });
});
