import type { AttributeResultsDto } from './attribute-results-dto.js';

export interface RecalculateAttributeResultsCommand {
  readonly semesterCode: string;
  /** Versión vigente que el usuario vio al pedir el recálculo (0 si aún no había resultados). */
  readonly baseVersion: number;
  readonly actorId: string;
  readonly ip?: string | undefined;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export type RecalculateAttributeResultsResult = AttributeResultsDto;
