import type { AttributeResultsDto } from './attribute-results-dto.js';

export interface CalculateAttributeResultsCommand {
  readonly semesterCode: string;
  readonly actorId: string;
  readonly ip?: string | undefined;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export type CalculateAttributeResultsResult = AttributeResultsDto;
