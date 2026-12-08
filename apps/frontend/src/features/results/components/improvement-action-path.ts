import {
  improvementActionPrefillSearchSchema,
  type ImprovementActionPrefillSearchDto,
} from '@sigoa/shared';

/** Ruta del formulario de acciones de mejora; la implementa HU-064. */
export const IMPROVEMENT_ACTION_NEW_PATH = '/acciones-mejora/nueva';

/** URL del formulario con el AG y el resultado de origen (CA2, RS-062). */
export function buildImprovementActionPath(search: ImprovementActionPrefillSearchDto): string {
  const valid = improvementActionPrefillSearchSchema.parse(search);
  const params = new URLSearchParams({
    attributeResultId: valid.attributeResultId,
    attributeId: valid.attributeId,
    semester: valid.semester,
  });
  return `${IMPROVEMENT_ACTION_NEW_PATH}?${params.toString()}`;
}
