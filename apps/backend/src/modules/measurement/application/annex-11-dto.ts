import { annex11ResponseSchema, type Annex11ResponseDto } from '@sigoa/shared';
import type { CourseMeasurement } from '../domain/entities/course-measurement.js';
import type { IndicatorResult } from '../domain/entities/indicator-result.js';
import type { StudentRecord } from '../domain/entities/student-record.js';
import type { IndicatorResultCalculation } from '../domain/policies/measurement-scoring.js';

export interface Annex11IndicatorLabel {
  readonly indicatorId: string;
  readonly code: string;
}

export interface Annex11StudentView {
  readonly record: StudentRecord;
  readonly code: string;
  readonly fullName: string;
  readonly results: readonly IndicatorResultCalculation[];
}

export interface BuildAnnex11DtoInput {
  readonly measurement: CourseMeasurement;
  readonly general: Annex11ResponseDto['general'];
  readonly threshold: number;
  readonly goal: number;
  readonly indicators: readonly Annex11IndicatorLabel[];
  readonly results: readonly IndicatorResult[];
  readonly students: readonly Annex11StudentView[];
}

/** Ensambla y valida el DTO del Anexo 11; se parsea antes de confirmar la transacción. */
export function buildAnnex11Dto(input: BuildAnnex11DtoInput): Annex11ResponseDto {
  const codeByIndicatorId = new Map(
    input.indicators.map((indicator) => [indicator.indicatorId, indicator.code]),
  );

  const indicators = [...input.results]
    .map((result) => ({
      indicatorId: result.indicatorId,
      code: codeByIndicatorId.get(result.indicatorId) ?? '',
      achievedCount: result.achievedCount,
      notAchievedCount: result.notAchievedCount,
      evaluatedCount: result.evaluatedCount,
      percentage: result.percentage,
    }))
    .sort((a, b) => a.code.localeCompare(b.code, 'es'));

  const students = input.students.map((student, index) => ({
    number: index + 1,
    studentId: student.record.studentId,
    code: student.code,
    fullName: student.fullName,
    status:
      student.record.status === 'NOT_EVALUATED'
        ? ('NOT_EVALUATED' as const)
        : ('EVALUATED' as const),
    notEvaluatedReason: student.record.notEvaluatedReason,
    comment: student.record.teacherComment,
    scores: student.results.map((result) => ({
      indicatorId: result.indicatorId,
      normalizedScore: result.normalizedScore,
      achieved: result.achieved,
    })),
  }));

  return annex11ResponseSchema.parse({
    measurement: { id: input.measurement.id, status: input.measurement.status },
    general: input.general,
    threshold: input.threshold,
    goal: input.goal,
    indicators,
    indirect: null,
    students,
  });
}
