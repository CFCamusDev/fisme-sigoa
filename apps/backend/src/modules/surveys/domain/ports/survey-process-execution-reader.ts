import type { ProcessExecutionStatusValue, ProcessTypeValue } from '@sigoa/shared';

export interface SurveyProcessExecutionSummary {
  readonly id: string;
  readonly name: string;
  readonly type: ProcessTypeValue;
  readonly status: ProcessExecutionStatusValue;
  readonly catalogVersionId: string;
}

export interface SurveyProcessExecutionReader {
  findByIds(ids: readonly string[]): Promise<readonly SurveyProcessExecutionSummary[]>;
}
