import { registerImprovementActionRequestSchema } from '@sigoa/shared';
import type { z } from 'zod';

/**
 * Esquema del formulario: la variante del esquema compartido cuyo origen es un resultado de AG. El
 * origen llega por la búsqueda de la ruta (RS-062), no se elige en el formulario.
 */
export const improvementActionFormSchema = registerImprovementActionRequestSchema.options[0];

export type ImprovementActionFormValues = z.input<typeof improvementActionFormSchema>;
export type ImprovementActionFormPayload = z.output<typeof improvementActionFormSchema>;
