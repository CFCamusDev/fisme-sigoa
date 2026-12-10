import type { ActionReport, ActionReportProps } from '../entities/action-report.js';

export interface ActionReportRepository {
  /** Inserta el informe con sus evidencias. Solo existe `create`: el informe es inmutable. */
  create(report: ActionReport): Promise<void>;

  findByAction(actionId: string): Promise<ActionReportProps | null>;
}
