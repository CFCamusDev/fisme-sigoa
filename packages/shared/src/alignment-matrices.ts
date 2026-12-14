import { z } from 'zod';
import { studyPlanStatusSchema } from './study-plans.js';
import { minLengthMessage } from './validation-messages.js';

export const ALIGNMENT_ID_MAX_LENGTH = 64;
export const ALIGNMENT_MARK_SCALE_MAX_LABELS = 6;
export const ALIGNMENT_MARK_LABEL_MAX_LENGTH = 20;
export const ALIGNMENT_MAX_CHANGES_PER_REQUEST = 100;

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 32 || code === 127) {
      return true;
    }
  }
  return false;
}

function idSchema(label: string) {
  return z
    .string({ message: `El identificador ${label} es obligatorio` })
    .trim()
    .min(1, `El identificador ${label} es obligatorio`)
    .max(
      ALIGNMENT_ID_MAX_LENGTH,
      `El identificador ${label} no puede superar ${ALIGNMENT_ID_MAX_LENGTH} caracteres`,
    );
}

export const alignmentMarkLabelSchema = z
  .string({ message: 'Cada etiqueta de la escala debe ser texto' })
  .trim()
  .min(1, minLengthMessage('Cada etiqueta de la escala', 1))
  .max(
    ALIGNMENT_MARK_LABEL_MAX_LENGTH,
    `Cada etiqueta de la escala no puede superar ${ALIGNMENT_MARK_LABEL_MAX_LENGTH} caracteres`,
  )
  .refine((value) => !hasControlCharacters(value), {
    message: 'Las etiquetas de la escala no pueden contener caracteres de control',
  });

export const alignmentMarkScaleSchema = z
  .array(alignmentMarkLabelSchema, {
    message: 'La escala de marcas debe ser una lista de etiquetas',
  })
  .min(1, 'La escala de marcas debe tener al menos 1 etiqueta')
  .max(
    ALIGNMENT_MARK_SCALE_MAX_LABELS,
    `La escala de marcas no puede superar ${ALIGNMENT_MARK_SCALE_MAX_LABELS} etiquetas`,
  )
  .superRefine((labels, ctx) => {
    const seen = new Set<string>();
    labels.forEach((label, index) => {
      const normalized = label.toLowerCase();
      if (seen.has(normalized)) {
        ctx.addIssue({
          code: 'custom',
          path: [index],
          message: `La etiqueta «${label}» está duplicada en la escala de marcas`,
        });
      }
      seen.add(normalized);
    });
  });

export const alignmentStudyPlanParamsSchema = z
  .object({
    studyPlanId: idSchema('del plan de estudios'),
  })
  .strict();

export type AlignmentStudyPlanParams = z.infer<typeof alignmentStudyPlanParamsSchema>;

export const alignmentMatrixParamsSchema = z
  .object({
    id: idSchema('de la matriz'),
  })
  .strict();

export type AlignmentMatrixParams = z.infer<typeof alignmentMatrixParamsSchema>;

export const openAlignmentMatrixRequestSchema = z
  .object({
    studyPlanId: idSchema('del plan de estudios'),
    markScale: alignmentMarkScaleSchema.optional(),
  })
  .strict();

export type OpenAlignmentMatrixRequest = z.infer<typeof openAlignmentMatrixRequestSchema>;
export type OpenAlignmentMatrixInput = z.input<typeof openAlignmentMatrixRequestSchema>;

export const alignmentCellChangeSchema = z
  .object({
    courseId: idSchema('del curso'),
    attributeId: idSchema('del atributo'),
    mark: z
      .string({ message: 'La marca debe ser texto o nulo' })
      .trim()
      .min(1, minLengthMessage('La marca', 1))
      .max(
        ALIGNMENT_MARK_LABEL_MAX_LENGTH,
        `La marca no puede superar ${ALIGNMENT_MARK_LABEL_MAX_LENGTH} caracteres`,
      )
      .nullable(),
  })
  .strict();

export type AlignmentCellChangeDto = z.infer<typeof alignmentCellChangeSchema>;

export const markAlignmentCellsRequestSchema = z
  .object({
    changes: z
      .array(alignmentCellChangeSchema, {
        message: 'Debes indicar la lista de cambios a aplicar',
      })
      .min(1, 'Debes enviar al menos un cambio para actualizar la matriz')
      .max(
        ALIGNMENT_MAX_CHANGES_PER_REQUEST,
        `No se pueden enviar más de ${ALIGNMENT_MAX_CHANGES_PER_REQUEST} cambios por solicitud`,
      ),
  })
  .strict();

export type MarkAlignmentCellsRequest = z.infer<typeof markAlignmentCellsRequestSchema>;

export const updateAlignmentMarkScaleRequestSchema = z
  .object({
    markScale: alignmentMarkScaleSchema,
  })
  .strict();

export type UpdateAlignmentMarkScaleRequest = z.infer<typeof updateAlignmentMarkScaleRequestSchema>;

export const alignmentMatrixViewSchema = z
  .object({
    studyPlan: z
      .object({
        id: z.string().min(1),
        curriculumNumber: z.number().int().min(1),
        version: z.number().int().min(1),
        status: studyPlanStatusSchema,
      })
      .strict(),
    catalogVersion: z
      .object({
        id: z.string().min(1),
        number: z.number().int().min(1),
      })
      .strict(),
    matrix: z
      .object({
        id: z.string().min(1),
        markScale: z.array(z.string().min(1)).min(1),
      })
      .strict()
      .nullable(),
    attributes: z.array(
      z
        .object({
          id: z.string().min(1),
          code: z.string().min(1),
          name: z.string().min(1),
          order: z.number().int().min(1),
        })
        .strict(),
    ),
    courses: z.array(
      z
        .object({
          id: z.string().min(1),
          cycle: z.number().int().min(1),
          code: z.string().min(1),
          name: z.string().min(1),
          credits: z.number().int().min(0),
        })
        .strict(),
    ),
    marks: z.array(
      z
        .object({
          courseId: z.string().min(1),
          attributeId: z.string().min(1),
          mark: z.string().min(1),
        })
        .strict(),
    ),
  })
  .strict();

export type AlignmentMatrixViewDto = z.infer<typeof alignmentMatrixViewSchema>;

export const openAlignmentMatrixResponseSchema = z
  .object({
    view: alignmentMatrixViewSchema,
    created: z.boolean(),
  })
  .strict();

export type OpenAlignmentMatrixResponse = z.infer<typeof openAlignmentMatrixResponseSchema>;

export const markAlignmentCellsResponseSchema = z
  .object({
    view: alignmentMatrixViewSchema,
    changed: z.number().int().min(0),
  })
  .strict();

export type MarkAlignmentCellsResponse = z.infer<typeof markAlignmentCellsResponseSchema>;

export const updateAlignmentMarkScaleResponseSchema = z
  .object({
    view: alignmentMatrixViewSchema,
    changed: z.number().int().min(0),
  })
  .strict();

export type UpdateAlignmentMarkScaleResponse = z.infer<
  typeof updateAlignmentMarkScaleResponseSchema
>;
