import type { AttributesBelowTargetDto } from './attributes-below-target-dto.js';

export interface ListAttributesBelowTargetCommand {
  readonly semesterCode: string;
  readonly actorId: string;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export type ListAttributesBelowTargetResult = AttributesBelowTargetDto;
