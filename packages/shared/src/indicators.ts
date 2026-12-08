import { z } from 'zod';

export const INDICATOR_ID_MAX_LENGTH = 64;
export const INDICATOR_MIN_COUNT = 1;
export const INDICATOR_MAX_COUNT = 30;
export const INDICATOR_DEFAULT_COUNT = 3;
export const INDICATOR_MAX_CRITERIA_PER_INDICATOR = 30;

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
      INDICATOR_ID_MAX_LENGTH,
      `El identificador ${label} no puede superar ${INDICATOR_ID_MAX_LENGTH} caracteres`,
    )
    .refine((value) => !hasControlCharacters(value), {
      message: `El identificador ${label} no puede contener caracteres de control`,
    });
}

export const indicatorCalculationModeSchema = z.enum(['SUM', 'AVERAGE'], {
  message: 'El modo de cálculo debe ser SUM o AVERAGE',
});
export type IndicatorCalculationModeDto = z.infer<typeof indicatorCalculationModeSchema>;

export const indicatorMappingModeSchema = z.enum(['ONE_TO_ONE', 'GROUPED'], {
  message: 'El modo de mapeo debe ser ONE_TO_ONE o GROUPED',
});
export type IndicatorMappingModeDto = z.infer<typeof indicatorMappingModeSchema>;

export const groupedIndicatorInputSchema = z
  .object({
    criterionIds: z
      .array(idSchema('del criterio'), {
        message: 'Los criterios del indicador son obligatorios',
      })
      .min(1, 'Cada indicador debe tener al menos un criterio asignado')
      .max(
        INDICATOR_MAX_CRITERIA_PER_INDICATOR,
        `Un indicador no puede superar los ${INDICATOR_MAX_CRITERIA_PER_INDICATOR} criterios`,
      ),
  })
  .strict();
export type GroupedIndicatorInputDto = z.infer<typeof groupedIndicatorInputSchema>;

const oneToOneIndicatorsRequestSchema = z
  .object({
    mode: z.literal('ONE_TO_ONE'),
    attributeId: idSchema('del atributo del graduado'),
  })
  .strict();

const groupedIndicatorsRequestSchema = z
  .object({
    mode: z.literal('GROUPED'),
    attributeId: idSchema('del atributo del graduado'),
    calculationMode: indicatorCalculationModeSchema,
    indicators: z
      .array(groupedIndicatorInputSchema, {
        message: 'La lista de indicadores es obligatoria',
      })
      .min(INDICATOR_MIN_COUNT, `Debes definir al menos ${INDICATOR_MIN_COUNT} indicador`)
      .max(INDICATOR_MAX_COUNT, `No puedes definir más de ${INDICATOR_MAX_COUNT} indicadores`),
  })
  .strict();

export const defineIndicatorsRequestSchema = z
  .discriminatedUnion('mode', [oneToOneIndicatorsRequestSchema, groupedIndicatorsRequestSchema])
  .superRefine((value, ctx) => {
    if (value.mode !== 'GROUPED') {
      return;
    }
    const seen = new Set<string>();
    for (let i = 0; i < value.indicators.length; i++) {
      const indicator = value.indicators[i]!;
      for (let j = 0; j < indicator.criterionIds.length; j++) {
        const criterionId = indicator.criterionIds[j]!;
        if (seen.has(criterionId)) {
          ctx.addIssue({
            code: 'custom',
            path: ['indicators', i, 'criterionIds', j],
            message: 'Cada criterio solo puede asignarse a un indicador',
          });
        }
        seen.add(criterionId);
      }
    }
  });
export type DefineIndicatorsRequestDto = z.infer<typeof defineIndicatorsRequestSchema>;

export const indicatorDtoSchema = z
  .object({
    id: idSchema('del indicador'),
    code: z
      .string()
      .trim()
      .regex(/^ID[0-9]{2}$/, 'El código del indicador debe tener el formato ID01–ID30'),
    calculationMode: indicatorCalculationModeSchema,
    attributeId: idSchema('del atributo del graduado'),
    criterionIds: z.array(idSchema('del criterio')),
    maxScore: z.number().nonnegative(),
  })
  .strict();
export type IndicatorDto = z.infer<typeof indicatorDtoSchema>;

export const indicatorAvailableAttributeDtoSchema = z
  .object({
    id: idSchema('del atributo del graduado'),
    code: z.string().trim().min(1),
    name: z.string().trim().min(1),
  })
  .strict();
export type IndicatorAvailableAttributeDto = z.infer<typeof indicatorAvailableAttributeDtoSchema>;

export const indicatorMappingDtoSchema = z
  .object({
    attributeId: idSchema('del atributo del graduado').nullable(),
    indicators: z.array(indicatorDtoSchema),
    unmappedCriterionIds: z.array(idSchema('del criterio')),
    complete: z.boolean(),
    availableAttributes: z.array(indicatorAvailableAttributeDtoSchema),
  })
  .strict();
export type IndicatorMappingDto = z.infer<typeof indicatorMappingDtoSchema>;

export const defineIndicatorsResponseSchema = z
  .object({
    mapping: indicatorMappingDtoSchema,
    changed: z.boolean(),
  })
  .strict();
export type DefineIndicatorsResponseDto = z.infer<typeof defineIndicatorsResponseSchema>;
