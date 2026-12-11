import {
  ONBOARDING_MILESTONE_KEYS,
  type OnboardingMilestoneDto,
  type OnboardingMilestoneKey,
} from '@sigoa/shared';

export type MilestoneScope = 'GLOBAL' | 'OWN_EXACT';
export type MilestoneDoneRule = 'AT_LEAST_ONE' | 'NONE_PENDING';

export interface MilestoneRule {
  readonly permission: string;
  /**
   * `GLOBAL`: exige la concesión con alcance Global. `OWN_EXACT`: exige que la concesión efectiva
   * sea `OWN`; un `GLOBAL` no la cumple (el Administrador no recibe «Mis …», CA12).
   */
  readonly scope: MilestoneScope;
  readonly done: MilestoneDoneRule;
  readonly showCount: boolean;
}

export interface EffectiveGrant {
  readonly code: string;
  readonly scope: 'GLOBAL' | 'OWN';
}

const global = (permission: string, done: MilestoneDoneRule, showCount = false): MilestoneRule => ({
  permission,
  scope: 'GLOBAL',
  done,
  showCount,
});

const own = (permission: string, done: MilestoneDoneRule, showCount = false): MilestoneRule => ({
  permission,
  scope: 'OWN_EXACT',
  done,
  showCount,
});

/** Qué permiso y alcance exige cada hito, cuándo está listo y si muestra su cantidad (HU-095). */
export const MILESTONE_RULES: Readonly<Record<OnboardingMilestoneKey, MilestoneRule>> = {
  SEMESTER_CURRENT: global('parametro.ver', 'AT_LEAST_ONE'),
  PARAMETERS_CURRENT: global('parametro.ver', 'AT_LEAST_ONE'),
  RESPONSE_SCALE: global('parametro.ver', 'AT_LEAST_ONE'),
  TEACHER_ACCOUNTS: global('usuario.ver', 'AT_LEAST_ONE'),
  STUDY_PLAN_CURRENT: global('academico.ver', 'AT_LEAST_ONE'),
  OFFERING_WITH_TEACHER: global('academico.ver', 'AT_LEAST_ONE', true),
  COMMITTEE_CURRENT: global('comite.ver', 'AT_LEAST_ONE'),
  CATALOG_CURRENT: global('catalogo.ver', 'AT_LEAST_ONE'),
  EXECUTION_THIS_YEAR: global('ejecucion.ver', 'AT_LEAST_ONE'),
  INSTRUMENTS_PENDING: global('instrumento.aprobar', 'NONE_PENDING', true),
  MEASUREMENTS_PENDING: global('medicion.revisar', 'NONE_PENDING', true),
  IMPROVEMENT_PLAN_THIS_YEAR: global('plan_mejora.ver', 'AT_LEAST_ONE'),
  STAKEHOLDERS: global('constituyente.ver', 'AT_LEAST_ONE'),
  STAKEHOLDER_LIST: global('constituyente.ver', 'AT_LEAST_ONE'),
  SESSION_WITH_SURVEY: global('sesion.ver', 'AT_LEAST_ONE'),
  MINUTES_IN_REVIEW_OR_SIGNED: global('sesion.ver', 'AT_LEAST_ONE'),
  UNMET_WITHOUT_ACTION: global('resultado.ver', 'NONE_PENDING', true),
  RESULTS_AVAILABLE: global('resultado.ver', 'AT_LEAST_ONE'),
  MY_OFFERING: own('instrumento.editar', 'AT_LEAST_ONE', true),
  MY_INSTRUMENT_SENT: own('instrumento.editar', 'AT_LEAST_ONE'),
  MY_INSTRUMENT_APPROVED: own('instrumento.editar', 'AT_LEAST_ONE'),
  MY_MEASUREMENT_SENT: own('instrumento.editar', 'AT_LEAST_ONE'),
  MY_MEASUREMENT_REVIEWED: own('instrumento.editar', 'AT_LEAST_ONE'),
  MY_ACTIONS_PENDING: own('accion_mejora.ver', 'NONE_PENDING', true),
};

function satisfies(rule: MilestoneRule, grants: readonly EffectiveGrant[]): boolean {
  const requiredScope = rule.scope === 'GLOBAL' ? 'GLOBAL' : 'OWN';
  return grants.some((grant) => grant.code === rule.permission && grant.scope === requiredScope);
}

/** Hitos que el actor puede ver según sus concesiones, en el orden del contrato. */
export function resolveVisibleMilestones(
  grants: readonly EffectiveGrant[],
): readonly OnboardingMilestoneKey[] {
  return ONBOARDING_MILESTONE_KEYS.filter((key) => satisfies(MILESTONE_RULES[key], grants));
}

/** Un hito «de cola» está listo cuando no queda nada pendiente; los demás, con al menos uno. */
export function isMilestoneDone(key: OnboardingMilestoneKey, count: number): boolean {
  return MILESTONE_RULES[key].done === 'NONE_PENDING' ? count === 0 : count >= 1;
}

/** Solo booleanos y conteos: nunca valores de parámetros ni datos personales (D7). */
export function toMilestoneDto(key: OnboardingMilestoneKey, count: number): OnboardingMilestoneDto {
  const done = isMilestoneDone(key, count);
  return MILESTONE_RULES[key].showCount ? { key, done, count } : { key, done };
}
