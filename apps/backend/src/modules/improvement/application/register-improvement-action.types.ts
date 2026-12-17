import type { ImprovementActionDto } from '@sigoa/shared';
import type { ImprovementActionSource } from '../domain/entities/improvement-action.js';

export interface RegisterImprovementActionCommand {
  readonly source: ImprovementActionSource;
  readonly name: string;
  readonly description: string;
  readonly attributeIds: readonly string[];
  readonly objectiveIds: readonly string[];
  /** Plazo como fecha UTC (solo fecha). */
  readonly deadline: Date;
  readonly resources: string;
  readonly goals: string;
  readonly responsibleMemberId: string;
  readonly actorId: string;
  readonly ip?: string | undefined;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export type RegisterImprovementActionResult = ImprovementActionDto;
