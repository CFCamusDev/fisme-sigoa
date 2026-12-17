import type { SurveyResultItem } from '@sigoa/shared';

export const MINUTES_CONTENT_SCHEMA_VERSION = 1;

export type MinutesSessionModality = 'VIRTUAL' | 'IN_PERSON' | 'HYBRID';

export interface MinutesGeneralInfo {
  /** Fecha de la sesión en formato `AAAA-MM-DD`. */
  readonly sessionDate: string;
  readonly startTime: string;
  readonly modality: MinutesSessionModality;
  readonly meetingUrl: string | null;
  readonly recordingUrl: string | null;
  readonly convenedBy: string;
}

export interface MinutesAgendaPoint {
  readonly number: number;
  readonly item: string;
}

export interface MinutesAttendeeLine {
  readonly number: number;
  readonly name: string;
  readonly role: string | null;
}

export interface MinutesEarlyClose {
  readonly minRequired: number;
  readonly reason: string | null;
}

export interface MinutesSurveyResults {
  readonly surveyId: string;
  readonly surveyTitle: string;
  readonly totalRespondents: number;
  readonly items: readonly SurveyResultItem[];
  readonly earlyClose?: MinutesEarlyClose;
}

/** Contenido prellenado del acta (secciones I a IV del Anexo 2); se guarda como snapshot (RN-007). */
export interface MinutesContent {
  readonly schemaVersion: typeof MINUTES_CONTENT_SCHEMA_VERSION;
  readonly general: MinutesGeneralInfo;
  readonly agenda: readonly MinutesAgendaPoint[];
  readonly attendees: readonly MinutesAttendeeLine[];
  readonly results: readonly MinutesSurveyResults[];
}
