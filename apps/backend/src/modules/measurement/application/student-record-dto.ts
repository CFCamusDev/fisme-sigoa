import { studentRecordResponseSchema, type StudentRecordResponseDto } from '@sigoa/shared';
import type { CriterionScore } from '../domain/entities/criterion-score.js';
import type { StudentRecord } from '../domain/entities/student-record.js';
import type { IndicatorResultCalculation } from '../domain/policies/measurement-scoring.js';

export interface BuildStudentRecordDtoInput {
  readonly record: StudentRecord;
  readonly scores: readonly CriterionScore[];
  readonly indicatorResults: readonly IndicatorResultCalculation[];
  readonly threshold: number;
}

export function buildStudentRecordDto(input: BuildStudentRecordDtoInput): StudentRecordResponseDto {
  return studentRecordResponseSchema.parse({
    id: input.record.id,
    measurementId: input.record.measurementId,
    studentId: input.record.studentId,
    status: input.record.status,
    notEvaluatedReason: input.record.notEvaluatedReason,
    notEvaluatedDetail: input.record.notEvaluatedDetail,
    teacherComment: input.record.teacherComment,
    scores: input.scores.map((score) => ({
      criterionId: score.criterionId,
      levelId: score.levelId,
      score: score.score,
    })),
    indicatorResults: input.indicatorResults.map((result) => ({
      indicatorId: result.indicatorId,
      code: result.code,
      attributeId: result.attributeId,
      rawScore: result.rawScore,
      maxScore: result.maxScore,
      normalizedScore: result.normalizedScore,
      achieved: result.achieved,
    })),
    threshold: input.threshold,
    updatedAt: input.record.updatedAt.toISOString(),
  });
}
