import type { AlignmentMark } from '../domain/entities/alignment-mark.js';
import type { AlignmentMatrix } from '../domain/entities/alignment-matrix.js';
import type { AlignmentStudyPlanStatus } from '../domain/policies/assert-study-plan-editable.js';
import type {
  AlignmentAttributeInfo,
  AlignmentCatalogVersionInfo,
  AlignmentCourseInfo,
  AlignmentStudyPlanInfo,
} from '../domain/ports/alignment-source-reader.js';

export interface AlignmentMatrixViewDto {
  readonly studyPlan: {
    readonly id: string;
    readonly curriculumNumber: number;
    readonly version: number;
    readonly status: AlignmentStudyPlanStatus;
  };
  readonly catalogVersion: {
    readonly id: string;
    readonly number: number;
  };
  readonly matrix: {
    readonly id: string;
    readonly markScale: readonly string[];
  } | null;
  readonly attributes: readonly {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly order: number;
  }[];
  readonly courses: readonly {
    readonly id: string;
    readonly cycle: number;
    readonly code: string;
    readonly name: string;
    readonly credits: number;
  }[];
  readonly marks: readonly {
    readonly courseId: string;
    readonly attributeId: string;
    readonly mark: string;
  }[];
}

export function buildAlignmentMatrixViewDto(params: {
  readonly studyPlan: AlignmentStudyPlanInfo;
  readonly catalogVersion: AlignmentCatalogVersionInfo;
  readonly matrix: AlignmentMatrix | null;
  readonly attributes: readonly AlignmentAttributeInfo[];
  readonly courses: readonly AlignmentCourseInfo[];
  readonly marks: readonly AlignmentMark[];
}): AlignmentMatrixViewDto {
  return {
    studyPlan: {
      id: params.studyPlan.id,
      curriculumNumber: params.studyPlan.curriculumNumber,
      version: params.studyPlan.version,
      status: params.studyPlan.status,
    },
    catalogVersion: {
      id: params.catalogVersion.id,
      number: params.catalogVersion.number,
    },
    matrix: params.matrix
      ? {
          id: params.matrix.id,
          markScale: params.matrix.markScale.toLabels(),
        }
      : null,
    attributes: params.attributes.map((attribute) => ({
      id: attribute.id,
      code: attribute.code,
      name: attribute.name,
      order: attribute.order,
    })),
    courses: params.courses.map((course) => ({
      id: course.id,
      cycle: course.cycle,
      code: course.code,
      name: course.name,
      credits: course.credits,
    })),
    marks: params.marks.map((mark) => ({
      courseId: mark.courseId,
      attributeId: mark.attributeId,
      mark: mark.mark,
    })),
  };
}
