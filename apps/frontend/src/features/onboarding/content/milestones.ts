import type { OnboardingMilestoneKey } from '@sigoa/shared';
import type { TourProfile } from './types';

/** Texto corto de cada hito (chips «Antes necesitas» y lista «Primeros pasos»). */
export const MILESTONE_LABELS: Readonly<Record<OnboardingMilestoneKey, string>> = {
  SEMESTER_CURRENT: 'Semestre registrado',
  PARAMETERS_CURRENT: 'Parámetros vigentes',
  RESPONSE_SCALE: 'Escala de respuesta',
  TEACHER_ACCOUNTS: 'Cuentas de docentes',
  STUDY_PLAN_CURRENT: 'Plan de estudios vigente',
  OFFERING_WITH_TEACHER: 'Cursos con docente asignado',
  COMMITTEE_CURRENT: 'Comité vigente',
  CATALOG_CURRENT: 'Catálogo vigente',
  EXECUTION_THIS_YEAR: 'Ejecución del año',
  INSTRUMENTS_PENDING: 'Instrumentos por aprobar',
  MEASUREMENTS_PENDING: 'Mediciones por revisar',
  IMPROVEMENT_PLAN_THIS_YEAR: 'Plan de mejora del año',
  STAKEHOLDERS: 'Constituyentes registrados',
  STAKEHOLDER_LIST: 'Lista del Anexo 3',
  SESSION_WITH_SURVEY: 'Sesión con encuesta',
  MINUTES_IN_REVIEW_OR_SIGNED: 'Acta en revisión o firmada',
  UNMET_WITHOUT_ACTION: 'AG sin acción de mejora',
  RESULTS_AVAILABLE: 'Resultados del semestre',
  MY_OFFERING: 'Curso asignado',
  MY_INSTRUMENT_SENT: 'Instrumento enviado',
  MY_INSTRUMENT_APPROVED: 'Instrumento aprobado',
  MY_MEASUREMENT_SENT: 'Medición enviada',
  MY_MEASUREMENT_REVIEWED: 'Medición revisada',
  MY_ACTIONS_PENDING: 'Acciones pendientes',
};

/** Nombre del perfil en el encabezado del popover del tour. */
export const PROFILE_LABELS: Readonly<Record<TourProfile, string>> = {
  ADMINISTRATOR: 'Administrador',
  PRESIDENT: 'Presidente del Comité',
  MEMBER: 'Miembro del Comité',
  TEACHER: 'Docente',
  READER: 'Director EPIS',
};
