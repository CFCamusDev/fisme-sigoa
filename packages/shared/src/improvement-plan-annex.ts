import { z } from 'zod';
import { IMPROVEMENT_PLAN_ID_MAX_LENGTH } from './improvement-plans.js';

/** Código de la plantilla oficial del Anexo 4 (acciones de mejora). */
export const IMPROVEMENT_PLAN_ANNEX_TEMPLATE_CODE = 'FO-04';

/** Tope de enlaces de evidencia por acción en el Anexo 4 (HU-068). */
export const IMPROVEMENT_PLAN_ANNEX_MAX_EVIDENCES = 10;

/** Parámetros de `GET /improvement-plans/:id/annex-4/pdf`. La respuesta es un PDF binario. */
export const improvementPlanAnnexParamsSchema = z
  .object({
    id: z.string().trim().min(1).max(IMPROVEMENT_PLAN_ID_MAX_LENGTH),
  })
  .strict();
export type ImprovementPlanAnnexParamsDto = z.infer<typeof improvementPlanAnnexParamsSchema>;
