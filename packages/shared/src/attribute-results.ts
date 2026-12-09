import { z } from 'zod';
import { semesterCodeSchema } from './semester.js';

export const ATTRIBUTE_RESULTS_MAX_ROWS = 50;
export const ATTRIBUTE_RESULTS_MAX_VERSION = 1_000_000;
export const ATTRIBUTE_RESULTS_MAX_THRESHOLDS = 100;

const percentSchema = z.number().min(0).max(100);
const countSchema = z.number().int().min(0);
const textSchema = z.string().min(1).max(500);

/** Consulta `GET /results/graduate-attributes?semester=AAAA-I`. */
export const attributeResultsQuerySchema = z.object({ semester: semesterCodeSchema }).strict();
export type AttributeResultsQueryDto = z.infer<typeof attributeResultsQuerySchema>;

/**
 * Cuerpo de `POST /results/graduate-attributes/recalculate`. `baseVersion` es la versión que el
 * usuario vio (0 si aún no había resultados): solo gana quien parte de la vigente (RN-007).
 */
export const recalculateAttributeResultsRequestSchema = z
  .object({
    semester: semesterCodeSchema,
    baseVersion: z.number().int().min(0).max(ATTRIBUTE_RESULTS_MAX_VERSION),
  })
  .strict();
export type RecalculateAttributeResultsRequestDto = z.infer<
  typeof recalculateAttributeResultsRequestSchema
>;

export const achievementWeightsSourceSchema = z.enum(['PLAN_ASSESSMENT', 'PARAMETERS']);
export const achievementTargetSourceSchema = z.enum(['PLAN_ASSESSMENT', 'META_AG']);

/** Parámetros y conteos usados en un cálculo (RN-005): se muestran en un resultado cerrado. */
export const attributeResultSnapshotSchema = z
  .object({
    schemaVersion: z.literal(1),
    weights: z
      .object({
        direct: countSchema,
        indirect: countSchema,
        source: achievementWeightsSourceSchema,
      })
      .strict(),
    target: z.object({ value: countSchema, source: achievementTargetSourceSchema }).strict(),
    thresholds: z.array(z.number()).max(ATTRIBUTE_RESULTS_MAX_THRESHOLDS),
    inputs: z
      .object({
        directAchieved: countSchema,
        directEvaluated: countSchema,
        indirectAchieved: countSchema,
        indirectAnswered: countSchema,
      })
      .strict(),
    measurementsConsidered: countSchema,
    surveysConsidered: countSchema,
    pendingMeasurements: countSchema,
  })
  .strict();
export type AttributeResultSnapshotDto = z.infer<typeof attributeResultSnapshotSchema>;

export const attributeResultSchema = z
  .object({
    attributeId: textSchema,
    attributeCode: textSchema,
    attributeName: textSchema,
    // Nulos como las columnas: el AG puede carecer de una de las dos mediciones (RS-061).
    directAchievement: percentSchema.nullable(),
    indirectAchievement: percentSchema.nullable(),
    combinedAchievement: percentSchema,
    target: percentSchema,
    meetsTarget: z.boolean(),
    incomplete: z.boolean(),
    parametersSnapshot: attributeResultSnapshotSchema,
  })
  .strict();
export type AttributeResultDto = z.infer<typeof attributeResultSchema>;

export const attributeResultsResponseSchema = z
  .object({
    semesterCode: semesterCodeSchema,
    /** 0 mientras el semestre no tenga mediciones para calcular. */
    version: z.number().int().min(0).max(ATTRIBUTE_RESULTS_MAX_VERSION),
    closed: z.boolean(),
    calculatedAt: z.string().datetime({ offset: true }).nullable(),
    calculatedBy: z.string().min(1).max(64).nullable(),
    results: z.array(attributeResultSchema).max(ATTRIBUTE_RESULTS_MAX_ROWS),
  })
  .strict();
export type AttributeResultsResponseDto = z.infer<typeof attributeResultsResponseSchema>;

/** Consulta `GET /results/graduate-attributes/below-target?semester=AAAA-I` (HU-062). */
export const attributesBelowTargetQuerySchema = attributeResultsQuerySchema;
export type AttributesBelowTargetQueryDto = z.infer<typeof attributesBelowTargetQuerySchema>;

/** AG que no cumple la meta, con el resultado de origen de la acción de mejora (RS-062). */
export const attributeBelowTargetSchema = z
  .object({
    attributeResultId: textSchema,
    attributeId: textSchema,
    attributeCode: textSchema,
    attributeName: textSchema,
    combinedAchievement: percentSchema,
    target: percentSchema,
    /** Puntos porcentuales que faltan para la meta. */
    shortfall: percentSchema,
    incomplete: z.boolean(),
  })
  .strict();
export type AttributeBelowTargetDto = z.infer<typeof attributeBelowTargetSchema>;

export const attributesBelowTargetResponseSchema = z
  .object({
    semesterCode: semesterCodeSchema,
    /** 0 mientras el semestre no tenga resultados guardados. */
    version: z.number().int().min(0).max(ATTRIBUTE_RESULTS_MAX_VERSION),
    closed: z.boolean(),
    items: z.array(attributeBelowTargetSchema).max(ATTRIBUTE_RESULTS_MAX_ROWS),
  })
  .strict();
export type AttributesBelowTargetResponseDto = z.infer<typeof attributesBelowTargetResponseSchema>;

/**
 * Búsqueda de `/acciones-mejora/nueva` al crear una acción desde un AG bajo la meta (CA2). La ruta
 * y el formulario los implementa HU-064; aquí solo se fija el contrato del origen.
 */
export const improvementActionPrefillSearchSchema = z
  .object({
    attributeResultId: textSchema,
    attributeId: textSchema,
    semester: semesterCodeSchema,
  })
  .strict();
export type ImprovementActionPrefillSearchDto = z.infer<
  typeof improvementActionPrefillSearchSchema
>;

/** Máximo de semestres que devuelve el histórico de un AG (los más recientes). */
export const ATTRIBUTE_HISTORY_MAX_POINTS = 40;

/** Ruta `GET /results/graduate-attributes/:attributeId/history` (HU-063). */
export const attributeHistoryParamsSchema = z
  .object({ attributeId: z.string().min(1).max(64) })
  .strict();
export type AttributeHistoryParamsDto = z.infer<typeof attributeHistoryParamsSchema>;

/** Sin parámetros de consulta: cualquier campo desconocido se rechaza. */
export const attributeHistoryQuerySchema = z.object({}).strict();
export type AttributeHistoryQueryDto = z.infer<typeof attributeHistoryQuerySchema>;

/** Resultado vigente de un AG en un semestre, con la meta de su snapshot (RN-005, RN-007). */
export const attributeHistoryPointSchema = z
  .object({
    semesterCode: semesterCodeSchema,
    version: z.number().int().min(1).max(ATTRIBUTE_RESULTS_MAX_VERSION),
    // Nulos como las columnas: el AG puede carecer de una de las dos mediciones (RS-061).
    directAchievement: percentSchema.nullable(),
    indirectAchievement: percentSchema.nullable(),
    combinedAchievement: percentSchema,
    target: percentSchema,
    meetsTarget: z.boolean(),
    incomplete: z.boolean(),
  })
  .strict();
export type AttributeHistoryPointDto = z.infer<typeof attributeHistoryPointSchema>;

export const attributeHistoryResponseSchema = z
  .object({
    attributeId: textSchema,
    attributeCode: textSchema,
    attributeName: textSchema,
    /** En orden cronológico ascendente; vacío si el AG aún no tiene resultados. */
    points: z.array(attributeHistoryPointSchema).max(ATTRIBUTE_HISTORY_MAX_POINTS),
  })
  .strict();
export type AttributeHistoryResponseDto = z.infer<typeof attributeHistoryResponseSchema>;
