import type { ActionFollowUpDto } from '@sigoa/shared';
import type { ActionFollowUpEvidenceProps } from '../domain/entities/action-follow-up.js';

export interface RegisterActionFollowUpCommand {
  readonly actionId: string;
  readonly progressPercent: number;
  readonly comment: string;
  readonly evidences: readonly ActionFollowUpEvidenceProps[];
  readonly actorId: string;
  readonly ip?: string | undefined;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export type RegisterActionFollowUpResult = ActionFollowUpDto;
