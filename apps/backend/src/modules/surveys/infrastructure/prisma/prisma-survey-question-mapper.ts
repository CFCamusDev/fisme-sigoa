import type { SurveyQuestion as PrismaSurveyQuestionRow } from '../../../../shared/prisma/generated/client.js';
import type { SurveyQuestion } from '../../domain/entities/survey-question.js';

export function mapPrismaSurveyQuestionRowToDomain(row: PrismaSurveyQuestionRow): SurveyQuestion {
  return {
    id: row.id,
    sectionId: row.sectionId,
    type: row.type,
    educationalObjectiveId: row.educationalObjectiveId,
    graduateAttributeId: row.graduateAttributeId,
    text: row.text,
    scaleId: row.scaleId,
    required: row.required,
    order: row.order,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
