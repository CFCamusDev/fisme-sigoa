import type { SurveyStatusValue } from '@sigoa/shared';

export interface ExecutionBoardSurveyItem {
  readonly id: string;
  readonly title: string;
  readonly status: SurveyStatusValue;
  readonly answered: number;
  readonly minRequired: number;
  readonly minimumReached: boolean;
}

export interface ExecutionBoardSurveysSummary {
  readonly total: number;
  readonly byStatus: Readonly<Record<SurveyStatusValue, number>>;
  readonly responses: number;
  readonly items: readonly ExecutionBoardSurveyItem[];
}

/**
 * Port of the board section «Encuestas» (RF-031, HU-040). Implemented by the `surveys` module and
 * composed in `routes.ts`, so `processes` never imports the interior of `surveys`.
 */
export interface ExecutionBoardSurveysReader {
  summarize(executionId: string): Promise<ExecutionBoardSurveysSummary>;
}
