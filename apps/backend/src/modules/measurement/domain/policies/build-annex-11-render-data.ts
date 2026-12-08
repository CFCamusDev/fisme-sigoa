import {
  ANNEX_11_INDIRECT_UNAVAILABLE_TEXT,
  type Annex11ResponseDto,
  type NotEvaluatedReasonDto,
} from '@sigoa/shared';

export interface Annex11RenderData {
  readonly scalars: Readonly<Record<string, string>>;
  readonly collections: Readonly<Record<string, readonly Readonly<Record<string, string>>[]>>;
}

const EMPTY_VALUE = '—';
const NOT_EVALUATED_LABEL = 'No evaluado';

const NOT_EVALUATED_REASON_LABELS: Readonly<Record<NotEvaluatedReasonDto, string>> = {
  DID_NOT_SUBMIT: 'No entregó',
  DISABLED: 'Inhabilitado',
  WITHDRAWN: 'Retirado',
  OTHER: 'Otro motivo',
};

const numberFormat = new Intl.NumberFormat('es-PE', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function formatPercentage(value: number | null): string {
  return value === null ? EMPTY_VALUE : `${numberFormat.format(value)} %`;
}

function orEmpty(value: string | null): string {
  return value !== null && value.trim().length > 0 ? value : EMPTY_VALUE;
}

/**
 * Construye las variables de la plantilla FO-11 (Anexo 11) desde el DTO del procesamiento.
 * Toda variable lleva un valor: el renderizador deja literal la que no tiene dato.
 */
export function buildAnnex11RenderData(dto: Annex11ResponseDto): Annex11RenderData {
  const scalars: Record<string, string> = {
    'attribute.name': orEmpty(dto.general.attributeName),
    'course.name': dto.general.courseName,
    'course.cycleAndCurriculum': dto.general.cycleAndCurriculum,
    'course.evidence': dto.general.evidence,
    'teacher.name': orEmpty(dto.general.teacherName),
    'results.indirect': dto.indirect
      ? formatPercentage(dto.indirect.percentage)
      : ANNEX_11_INDIRECT_UNAVAILABLE_TEXT,
    'results.goal': `${numberFormat.format(dto.goal)} %`,
  };

  const collections: Record<string, readonly Readonly<Record<string, string>>[]> = {
    indicators: dto.indicators.map((indicator) => ({
      'indicators.code': indicator.code,
      'indicators.achieved': String(indicator.achievedCount),
      'indicators.notAchieved': String(indicator.notAchievedCount),
      'indicators.evaluated': String(indicator.evaluatedCount),
      'indicators.percentage': formatPercentage(indicator.percentage),
    })),
    students: dto.students.map((student) => {
      const reason = student.notEvaluatedReason
        ? NOT_EVALUATED_REASON_LABELS[student.notEvaluatedReason]
        : null;
      const comment =
        student.status === 'NOT_EVALUATED'
          ? [`${NOT_EVALUATED_LABEL}${reason ? ` (${reason})` : ''}`, student.comment]
              .filter((part): part is string => !!part && part.trim().length > 0)
              .join('. ')
          : orEmpty(student.comment);
      return {
        'students.number': String(student.number),
        'students.code': student.code,
        'students.name': student.fullName,
        'students.comment': comment,
      };
    }),
  };

  dto.students.forEach((student, studentIndex) => {
    const scoreByIndicatorId = new Map(student.scores.map((score) => [score.indicatorId, score]));
    collections[`students[${studentIndex}].indicators`] = dto.indicators.map((indicator) => {
      const score = scoreByIndicatorId.get(indicator.indicatorId);
      return {
        'students.score':
          student.status === 'NOT_EVALUATED' || score?.normalizedScore == null
            ? NOT_EVALUATED_LABEL
            : numberFormat.format(score.normalizedScore),
      };
    });
  });

  return { scalars, collections };
}
