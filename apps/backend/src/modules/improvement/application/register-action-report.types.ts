import type { RegisterActionReportResponseDto } from '@sigoa/shared';
import type { ActionReportEvidenceProps } from '../domain/entities/action-report.js';

export interface RegisterActionReportCommand {
  readonly actionId: string;
  readonly summary: string;
  readonly results: string;
  readonly evidences: readonly ActionReportEvidenceProps[];
  readonly actorId: string;
  readonly ip?: string | undefined;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export type RegisterActionReportResult = RegisterActionReportResponseDto;
