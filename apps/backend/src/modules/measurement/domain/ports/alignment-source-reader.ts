import type { AlignmentStudyPlanStatus } from '../policies/assert-study-plan-editable.js';

export interface AlignmentStudyPlanInfo {
  readonly id: string;
  readonly programId: string;
  readonly curriculumNumber: number;
  readonly version: number;
  readonly status: AlignmentStudyPlanStatus;
}

export interface AlignmentCourseInfo {
  readonly id: string;
  readonly cycle: number;
  readonly code: string;
  readonly name: string;
  readonly credits: number;
}

export interface AlignmentCatalogVersionInfo {
  readonly id: string;
  readonly number: number;
}

export interface AlignmentAttributeInfo {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly order: number;
}

export interface AlignmentSourceReader {
  findStudyPlan(studyPlanId: string): Promise<AlignmentStudyPlanInfo | null>;
  listCourses(studyPlanId: string): Promise<readonly AlignmentCourseInfo[]>;
  findCurrentCatalogVersion(programId: string): Promise<AlignmentCatalogVersionInfo | null>;
  findCatalogVersion(catalogVersionId: string): Promise<AlignmentCatalogVersionInfo | null>;
  listAttributes(catalogVersionId: string): Promise<readonly AlignmentAttributeInfo[]>;
}
