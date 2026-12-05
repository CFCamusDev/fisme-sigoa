import type {
  SessionMinutesStatus,
  SessionSurveyStatus,
} from '../policies/session-document-status.js';

export interface SessionDocumentStatuses {
  readonly surveyStatuses: readonly SessionSurveyStatus[];
  /** Del acta más reciente a la más antigua. */
  readonly minutesStatusesNewestFirst: readonly SessionMinutesStatus[];
}

/**
 * Lee, en una consulta por tipo (sin N+1), los estados de encuestas y actas de varias sesiones
 * (HU-092, RF-032, RF-041). Toda sesión pedida aparece en el mapa, aunque no tenga documentos.
 */
export interface SessionDocumentStatusReader {
  findBySessionIds(sessionIds: readonly string[]): Promise<Map<string, SessionDocumentStatuses>>;
}
