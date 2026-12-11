import type { FirstStepMilestone, TourProfile, TourRequirement } from './types';
import { MILESTONE_LABELS } from './milestones';

const view = (permission: string): TourRequirement => ({ permission, scope: 'GLOBAL' });
const ownView = (permission: string): TourRequirement => ({ permission, scope: 'OWN' });

function step(
  key: FirstStepMilestone['key'],
  profile: TourProfile,
  href: string,
  requires: TourRequirement,
): FirstStepMilestone {
  return { key, label: MILESTONE_LABELS[key], profiles: [profile], href, requires };
}

/**
 * Hitos de «Primeros pasos» por perfil (propuesta §5.1). El Director ve un solo hito (D2-10): sus
 * otras consultas ya están en «Accesos rápidos» y el contrato no tiene claves para ellas.
 */
export const FIRST_STEPS: readonly FirstStepMilestone[] = [
  step('SEMESTER_CURRENT', 'ADMINISTRATOR', '/configuracion/semestres', view('parametro.ver')),
  step('PARAMETERS_CURRENT', 'ADMINISTRATOR', '/configuracion/parametros', view('parametro.ver')),
  step('RESPONSE_SCALE', 'ADMINISTRATOR', '/configuracion/escalas', view('parametro.ver')),
  step('TEACHER_ACCOUNTS', 'ADMINISTRATOR', '/usuarios', view('usuario.ver')),
  step('STUDY_PLAN_CURRENT', 'ADMINISTRATOR', '/planes-estudio', view('academico.ver')),
  step('OFFERING_WITH_TEACHER', 'ADMINISTRATOR', '/cursos-semestre', view('academico.ver')),
  step('COMMITTEE_CURRENT', 'PRESIDENT', '/comite-calidad', view('comite.ver')),
  step('CATALOG_CURRENT', 'PRESIDENT', '/catalogo/versiones', view('catalogo.ver')),
  step('EXECUTION_THIS_YEAR', 'PRESIDENT', '/ejecuciones', view('ejecucion.ver')),
  step(
    'INSTRUMENTS_PENDING',
    'PRESIDENT',
    '/instrumentos-por-aprobar',
    view('instrumento.aprobar'),
  ),
  step('MEASUREMENTS_PENDING', 'PRESIDENT', '/mediciones-por-revisar', view('medicion.revisar')),
  step('IMPROVEMENT_PLAN_THIS_YEAR', 'PRESIDENT', '/planes-mejora', view('plan_mejora.ver')),
  step('STAKEHOLDERS', 'MEMBER', '/constituyentes', view('constituyente.ver')),
  step('STAKEHOLDER_LIST', 'MEMBER', '/listas-constituyentes', view('constituyente.ver')),
  step('SESSION_WITH_SURVEY', 'MEMBER', '/sesiones', view('sesion.ver')),
  step('MINUTES_IN_REVIEW_OR_SIGNED', 'MEMBER', '/sesiones', view('sesion.ver')),
  step('UNMET_WITHOUT_ACTION', 'MEMBER', '/resultados', view('resultado.ver')),
  step('RESULTS_AVAILABLE', 'READER', '/resultados', view('resultado.ver')),
  step('MY_OFFERING', 'TEACHER', '/mis-cursos', ownView('instrumento.editar')),
  step('MY_INSTRUMENT_SENT', 'TEACHER', '/mis-cursos', ownView('instrumento.editar')),
  step('MY_INSTRUMENT_APPROVED', 'TEACHER', '/mis-cursos', ownView('instrumento.editar')),
  step('MY_MEASUREMENT_SENT', 'TEACHER', '/mis-cursos', ownView('instrumento.editar')),
  step('MY_MEASUREMENT_REVIEWED', 'TEACHER', '/mis-cursos', ownView('instrumento.editar')),
  step('MY_ACTIONS_PENDING', 'TEACHER', '/planes-mejora', view('plan_mejora.ver')),
];

export function getFirstStepsForProfile(profile: TourProfile): readonly FirstStepMilestone[] {
  return FIRST_STEPS.filter((entry) => entry.profiles.includes(profile));
}
