export interface PlanAssessmentExecutionInfo {
  readonly id: string;
  readonly programId: string;
  readonly type: string;
  readonly name: string;
  readonly status: string;
  readonly semester: {
    readonly id: string;
    readonly code: string;
  } | null;
  readonly catalogVersion: {
    readonly id: string;
    readonly number: number;
  };
}

export interface PlanAssessmentAttributeInfo {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly order: number;
}

export interface PlanAssessmentAlignedCourseInfo {
  readonly attributeId: string;
  readonly courseId: string;
  readonly cycle: number;
  readonly code: string;
  readonly name: string;
}

export interface PlanAssessmentSourceReader {
  findExecution(executionId: string): Promise<PlanAssessmentExecutionInfo | null>;
  listAttributes(catalogVersionId: string): Promise<readonly PlanAssessmentAttributeInfo[]>;
  listAlignedCourses(
    programId: string,
    catalogVersionId: string,
  ): Promise<readonly PlanAssessmentAlignedCourseInfo[]>;
}
