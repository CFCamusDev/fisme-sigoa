import type { SurveyResultItem, SurveyResultOpenAnswers } from '@sigoa/shared';
import type { MinutesSessionSource } from '../policies/minutes-assembler.js';

export type MinutesSourceExecutionStatus =
  'PLANNED' | 'IN_PROGRESS' | 'CONSOLIDATING' | 'PENDING_APPROVAL' | 'CLOSED' | 'VOIDED';

export type MinutesSourceProcessType = 'P611' | 'P612' | 'P613' | 'P621' | 'P622' | 'P623';

export interface MinutesSourceExecution {
  readonly programId: string;
  readonly programCode: string;
  readonly processType: MinutesSourceProcessType;
  readonly name: string;
  readonly status: MinutesSourceExecutionStatus;
}

export interface MinutesSourceAttendee {
  readonly name: string;
  readonly role: string | null;
}

export interface MinutesSourceSurveyResult {
  readonly totalRespondents: number;
  readonly items: readonly SurveyResultItem[];
  readonly openAnswers: readonly SurveyResultOpenAnswers[];
}

export interface MinutesSourceSurvey {
  readonly surveyId: string;
  readonly title: string;
  readonly status: 'DRAFT' | 'PUBLISHED' | 'CLOSED';
  readonly minParticipation?: number;
  readonly closeReason?: string | null;
  /** Resultado definitivo guardado al cerrar la encuesta; `null` si no existe. */
  readonly result: MinutesSourceSurveyResult | null;
}

/** Datos de la sesión con los que se prellena el acta; nunca incluye DNI ni correo. */
export interface MinutesSource {
  readonly sessionId: string;
  readonly session: MinutesSessionSource;
  readonly executions: readonly MinutesSourceExecution[];
  readonly attendees: readonly MinutesSourceAttendee[];
  readonly surveys: readonly MinutesSourceSurvey[];
}

export interface MinutesSourceReader {
  /** `null` si la sesión no existe. */
  read(sessionId: string): Promise<MinutesSource | null>;
}
