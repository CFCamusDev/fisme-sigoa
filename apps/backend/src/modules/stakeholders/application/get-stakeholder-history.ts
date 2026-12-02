import {
  stakeholderHistoryResponseSchema,
  type StakeholderHistoryResponse,
  type StakeholderHistoryYear,
} from '@sigoa/shared';
import { StakeholderNotFoundError } from '../domain/errors/stakeholder-not-found-error.js';
import {
  groupStakeholderHistoryByYear,
  type StakeholderHistoryYearGroup,
} from '../domain/policies/group-stakeholder-history-by-year.js';
import type { StakeholderHistoryReader } from '../domain/ports/stakeholder-history-reader.js';
import type { StakeholderLookup } from '../domain/ports/stakeholder-lookup.js';
import type { StakeholderPermissionChecker } from '../domain/ports/stakeholder-permission-checker.js';
import type { GetStakeholderHistoryQuery } from './get-stakeholder-history.types.js';
import { mapStakeholderToDto } from './stakeholder-dto.js';

export interface GetStakeholderHistoryDependencies {
  readonly stakeholderLookup: StakeholderLookup;
  readonly historyReader: StakeholderHistoryReader;
  readonly permissionChecker: StakeholderPermissionChecker;
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function mapYear(group: StakeholderHistoryYearGroup): StakeholderHistoryYear {
  return {
    year: group.year,
    lists: group.lists.map((item) => ({
      listId: item.listId,
      type: item.type,
      studyPlanNumber: item.studyPlanNumber,
      version: item.version,
      position: item.position,
    })),
    sessions: group.sessions.map((item) => ({
      sessionId: item.sessionId,
      sessionDate: toIsoDate(item.sessionDate),
      startTime: item.startTime,
      modality: item.modality,
      stakeholderType: item.stakeholderType,
      position: item.position,
    })),
    surveys: group.surveys.map((item) => ({
      surveyId: item.surveyId,
      title: item.title,
      sessionId: item.sessionId,
      sessionDate: toIsoDate(item.sessionDate),
      submittedAt: item.submittedAt.toISOString(),
      channel: item.channel,
    })),
    minutes: group.minutes.map((item) => ({
      minutesId: item.minutesId,
      number: item.number,
      sessionId: item.sessionId,
      sessionDate: toIsoDate(item.sessionDate),
      status: item.status,
    })),
  };
}

/**
 * Ficha del constituyente con su historial de participación por año (HU-024, RF-024, RS-037).
 * Requiere `constituyente.ver` (GLOBAL). Lectura pura: sin auditoría, igual que la búsqueda
 * de HU-021. Un constituyente anulado se consulta igual (RS-003).
 */
export class GetStakeholderHistoryUseCase {
  constructor(private readonly deps: GetStakeholderHistoryDependencies) {}

  async execute(query: GetStakeholderHistoryQuery): Promise<StakeholderHistoryResponse> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: query.actorId,
      permission: 'constituyente.ver',
      scope: 'GLOBAL',
    });

    const [stakeholder] = await this.deps.stakeholderLookup.findByIds([query.stakeholderId]);
    if (!stakeholder) {
      throw new StakeholderNotFoundError();
    }

    const participation = await this.deps.historyReader.findParticipation(stakeholder.id);
    const years = groupStakeholderHistoryByYear(participation).map(mapYear);

    return stakeholderHistoryResponseSchema.parse({
      stakeholder: mapStakeholderToDto(stakeholder),
      years,
    });
  }
}
