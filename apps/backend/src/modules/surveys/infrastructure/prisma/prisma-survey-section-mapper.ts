import type { SurveySection as PrismaSurveySectionRow } from '../../../../shared/prisma/generated/client.js';
import type { SurveySection } from '../../domain/entities/survey-section.js';

export function mapPrismaSurveySectionRowToDomain(row: PrismaSurveySectionRow): SurveySection {
  return {
    id: row.id,
    surveyId: row.surveyId,
    kind: row.kind,
    title: row.title,
    order: row.order,
    processExecutionId: row.processExecutionId,
    processType: row.processType,
    templateVersionId: row.templateVersionId,
    catalogVersionId: row.catalogVersionId,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}
