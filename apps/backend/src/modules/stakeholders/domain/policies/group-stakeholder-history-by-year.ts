import { STAKEHOLDER_LIST_TYPES } from '../entities/stakeholder-list-enums.js';
import type {
  ParticipationList,
  ParticipationMinutes,
  ParticipationSession,
  ParticipationSurvey,
  StakeholderParticipation,
} from '../ports/stakeholder-history-reader.js';

export interface StakeholderHistoryYearGroup {
  readonly year: number;
  readonly lists: readonly ParticipationList[];
  readonly sessions: readonly ParticipationSession[];
  readonly surveys: readonly ParticipationSurvey[];
  readonly minutes: readonly ParticipationMinutes[];
}

/** Año calendario de una fecha `@db.Date` (se lee en UTC para no depender de la zona horaria). */
export function yearOfDate(date: Date): number {
  return date.getUTCFullYear();
}

function dedupeBy<T>(items: readonly T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const id = key(item);
    if (!seen.has(id)) {
      seen.add(id);
      result.push(item);
    }
  }
  return result;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function typeRank(type: ParticipationList['type']): number {
  return STAKEHOLDER_LIST_TYPES.indexOf(type);
}

/**
 * Agrupa la participación del constituyente por año, del más reciente al más antiguo.
 * Una lista cuenta en el año de la lista; sesiones, encuestas y actas, en el año de la sesión.
 * Sin duplicados por identificador (un constituyente puede figurar en dos listas de la misma sesión).
 */
export function groupStakeholderHistoryByYear(
  participation: StakeholderParticipation,
): StakeholderHistoryYearGroup[] {
  const lists = dedupeBy(participation.lists, (item) => item.listId);
  const sessions = dedupeBy(participation.sessions, (item) => item.sessionId);
  const surveys = dedupeBy(participation.surveys, (item) => item.surveyId);
  const minutes = dedupeBy(participation.minutes, (item) => item.minutesId);

  const years = new Set<number>();
  for (const item of lists) years.add(item.year);
  for (const item of sessions) years.add(yearOfDate(item.sessionDate));
  for (const item of surveys) years.add(yearOfDate(item.sessionDate));
  for (const item of minutes) years.add(yearOfDate(item.sessionDate));

  return [...years]
    .sort((a, b) => b - a)
    .map((year) => ({
      year,
      lists: lists
        .filter((item) => item.year === year)
        .sort((a, b) => typeRank(a.type) - typeRank(b.type) || compareText(a.listId, b.listId)),
      sessions: sessions
        .filter((item) => yearOfDate(item.sessionDate) === year)
        .sort(
          (a, b) =>
            a.sessionDate.getTime() - b.sessionDate.getTime() ||
            compareText(a.startTime, b.startTime) ||
            compareText(a.sessionId, b.sessionId),
        ),
      surveys: surveys
        .filter((item) => yearOfDate(item.sessionDate) === year)
        .sort(
          (a, b) =>
            a.sessionDate.getTime() - b.sessionDate.getTime() ||
            a.submittedAt.getTime() - b.submittedAt.getTime() ||
            compareText(a.surveyId, b.surveyId),
        ),
      minutes: minutes
        .filter((item) => yearOfDate(item.sessionDate) === year)
        .sort(
          (a, b) =>
            a.sessionDate.getTime() - b.sessionDate.getTime() || compareText(a.number, b.number),
        ),
    }));
}
