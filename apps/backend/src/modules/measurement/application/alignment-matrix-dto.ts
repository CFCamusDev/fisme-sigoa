import { alignmentMatrixViewSchema, type AlignmentMatrixViewDto } from '@sigoa/shared';
import type { AlignmentMark } from '../domain/entities/alignment-mark.js';
import type { AlignmentMatrix } from '../domain/entities/alignment-matrix.js';
import type {
  AlignmentAttributeInfo,
  AlignmentCatalogVersionInfo,
  AlignmentCourseInfo,
  AlignmentStudyPlanInfo,
} from '../domain/ports/alignment-source-reader.js';

export type { AlignmentMatrixViewDto };

export function buildAlignmentMatrixViewDto(params: {
  readonly studyPlan: AlignmentStudyPlanInfo;
  readonly catalogVersion: AlignmentCatalogVersionInfo;
  readonly matrix: AlignmentMatrix | null;
  readonly attributes: readonly AlignmentAttributeInfo[];
  readonly courses: readonly AlignmentCourseInfo[];
  readonly marks: readonly AlignmentMark[];
}): AlignmentMatrixViewDto {
  return alignmentMatrixViewSchema.parse({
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
  });
}
