import { z } from 'zod';
import { courseMeasurementStatusSchema } from './course-measurements.js';
import { improvementActionStatusSchema } from './improvement-actions.js';
import { processExecutionStatusSchema } from './process-executions.js';
import { semesterCodeSchema } from './semester.js';
import { surveyStatusSchema } from './surveys.js';

export const DASHBOARD_UPCOMING_DAYS_MIN = 1;
export const DASHBOARD_UPCOMING_DAYS_MAX = 90;
export const DASHBOARD_UPCOMING_DAYS_DEFAULT = 14;
/** Filas máximas de las listas del dashboard (actividades y encuestas). */
export const DASHBOARD_LIST_MAX_ROWS = 10;

const countSchema = z.number().int().min(0);
const percentSchema = z.number().min(0).max(100);
const idSchema = z.string().min(1).max(64);
const textSchema = z.string().min(1).max(500);
const dateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Consulta `GET /dashboard?semester=AAAA-I&upcomingDays=14`. */
export const dashboardQuerySchema = z
  .object({
    semester: semesterCodeSchema.optional(),
    upcomingDays: z.coerce
      .number()
      .int()
      .min(DASHBOARD_UPCOMING_DAYS_MIN)
      .max(DASHBOARD_UPCOMING_DAYS_MAX)
      .default(DASHBOARD_UPCOMING_DAYS_DEFAULT),
  })
  .strict();
export type DashboardQueryDto = z.infer<typeof dashboardQuerySchema>;

export const dashboardScopeSchema = z.enum(['GLOBAL', 'OWN']);
export type DashboardScopeDto = z.infer<typeof dashboardScopeSchema>;

export const dashboardActivityKindSchema = z.enum(['OVERDUE', 'UPCOMING']);
export type DashboardActivityKindDto = z.infer<typeof dashboardActivityKindSchema>;

export const dashboardExecutionStatusCountSchema = z
  .object({ status: processExecutionStatusSchema, count: countSchema })
  .strict();

export const dashboardActivityItemSchema = z
  .object({
    id: idSchema,
    executionId: idSchema,
    executionName: textSchema,
    number: z.number().int().min(1),
    activity: textSchema,
    responsible: textSchema,
    endDate: dateOnlySchema,
    kind: dashboardActivityKindSchema,
  })
  .strict();

export const dashboardActivitiesSchema = z
  .object({
    overdue: countSchema,
    upcoming: countSchema,
    items: z.array(dashboardActivityItemSchema).max(DASHBOARD_LIST_MAX_ROWS),
  })
  .strict();

export const dashboardSurveyParticipationSchema = z
  .object({
    surveyId: idSchema,
    title: textSchema,
    status: surveyStatusSchema,
    invited: countSchema,
    answered: countSchema,
    percentage: percentSchema,
  })
  .strict();

export const dashboardAttributeAchievementSchema = z
  .object({
    attributeId: idSchema,
    code: textSchema,
    name: textSchema,
    combinedAchievement: percentSchema,
    target: percentSchema,
    meetsTarget: z.boolean(),
    incomplete: z.boolean(),
  })
  .strict();

export const dashboardActionStatusCountSchema = z
  .object({ status: improvementActionStatusSchema, count: countSchema })
  .strict();

export const dashboardMeasurementStatusCountSchema = z
  .object({ status: courseMeasurementStatusSchema, count: countSchema })
  .strict();

export const dashboardMyCoursesSchema = z
  .object({
    offeringCount: countSchema,
    measurementsByStatus: z.array(dashboardMeasurementStatusCountSchema).max(20),
  })
  .strict();

/**
 * Respuesta de `GET /dashboard` (RF-069, RS-064). Las secciones que no aplican al alcance del
 * actor llegan en `null`: con alcance `OWN` solo se informan `improvementActionsByStatus` y
 * `myCourses` (LS-9).
 */
export const dashboardResponseSchema = z
  .object({
    scope: dashboardScopeSchema,
    generatedAt: z.string().datetime(),
    semester: z.object({ code: semesterCodeSchema }).strict().nullable(),
    upcomingDays: z
      .number()
      .int()
      .min(DASHBOARD_UPCOMING_DAYS_MIN)
      .max(DASHBOARD_UPCOMING_DAYS_MAX),
    executionsByStatus: z.array(dashboardExecutionStatusCountSchema).max(20).nullable(),
    activities: dashboardActivitiesSchema.nullable(),
    surveyParticipation: z
      .array(dashboardSurveyParticipationSchema)
      .max(DASHBOARD_LIST_MAX_ROWS)
      .nullable(),
    attributeAchievement: z.array(dashboardAttributeAchievementSchema).max(50).nullable(),
    improvementActionsByStatus: z.array(dashboardActionStatusCountSchema).max(20),
    myCourses: dashboardMyCoursesSchema.nullable(),
  })
  .strict();
export type DashboardResponseDto = z.infer<typeof dashboardResponseSchema>;
