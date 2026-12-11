import { z } from 'zod';

/** Hitos de «Primeros pasos» por perfil (HU-095). */
export const ONBOARDING_MILESTONE_KEYS = [
  // Administrador
  'SEMESTER_CURRENT',
  'PARAMETERS_CURRENT',
  'RESPONSE_SCALE',
  'TEACHER_ACCOUNTS',
  'STUDY_PLAN_CURRENT',
  'OFFERING_WITH_TEACHER',
  // Presidente del Comité
  'COMMITTEE_CURRENT',
  'CATALOG_CURRENT',
  'EXECUTION_THIS_YEAR',
  'INSTRUMENTS_PENDING',
  'MEASUREMENTS_PENDING',
  'IMPROVEMENT_PLAN_THIS_YEAR',
  // Miembro del Comité
  'STAKEHOLDERS',
  'STAKEHOLDER_LIST',
  'SESSION_WITH_SURVEY',
  'MINUTES_IN_REVIEW_OR_SIGNED',
  'UNMET_WITHOUT_ACTION',
  // Director
  'RESULTS_AVAILABLE',
  // Docente
  'MY_OFFERING',
  'MY_INSTRUMENT_SENT',
  'MY_INSTRUMENT_APPROVED',
  'MY_MEASUREMENT_SENT',
  'MY_MEASUREMENT_REVIEWED',
  'MY_ACTIONS_PENDING',
] as const;

export const onboardingMilestoneKeySchema = z.enum(ONBOARDING_MILESTONE_KEYS);
export type OnboardingMilestoneKey = z.infer<typeof onboardingMilestoneKeySchema>;

export const onboardingMilestoneSchema = z
  .object({
    key: onboardingMilestoneKeySchema,
    done: z.boolean(),
    /** Cantidad pendiente o existente cuando el hito la muestra (p. ej. instrumentos por aprobar). */
    count: z.number().int().min(0).max(100000).optional(),
  })
  .strict();
export type OnboardingMilestoneDto = z.infer<typeof onboardingMilestoneSchema>;

/** Respuesta de `GET /me/onboarding-progress`: solo los hitos que el usuario puede ver. */
export const onboardingProgressResponseSchema = z
  .object({
    milestones: z.array(onboardingMilestoneSchema).max(ONBOARDING_MILESTONE_KEYS.length),
  })
  .strict();
export type OnboardingProgressResponseDto = z.infer<typeof onboardingProgressResponseSchema>;
