import { formatDate } from '@/lib/date';
import { STATUS, type StatusKey } from '@/lib/status';

const NUMBER_FORMAT = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 4 });
const ISO_DATE_PATTERN =
  /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?$/;

export const ENTITY_TYPE_LABELS: Readonly<Record<string, string>> = {
  ActionFollowUp: 'Seguimiento de acción',
  ActionImpactEvaluation: 'Evaluación de impacto',
  ActionReport: 'Informe de acción',
  ActivationToken: 'Token de activación',
  AlignmentMatrix: 'Matriz de alineamiento',
  AttributeResult: 'Resultado de AG',
  BackupRecord: 'Respaldo',
  CatalogVersion: 'Versión de catálogo',
  CommitteeMember: 'Miembro del Comité',
  Course: 'Curso',
  CourseImport: 'Importación de cursos',
  CourseMeasurement: 'Medición del curso',
  CourseOffering: 'Curso del semestre',
  EducationalObjective: 'Objetivo educacional',
  Enrollment: 'Matrícula',
  EnrollmentImport: 'Importación de matrículas',
  Evidence: 'Evidencia',
  GraduateAttribute: 'Atributo del graduado',
  ImprovementAction: 'Acción de mejora',
  ImprovementPlan: 'Plan de mejora',
  Indicator: 'Indicador',
  IndicatorResult: 'Resultado de indicador',
  Instrument: 'Instrumento',
  Invitation: 'Invitación',
  Minutes: 'Acta',
  Parameter: 'Parámetro',
  Permission: 'Permiso',
  PlanAssessment: 'Plan Assessment',
  ProcessExecution: 'Ejecución de proceso',
  Program: 'Programa',
  QualityCommittee: 'Comité de Calidad',
  ReferenceItem: 'Ítem de referencia',
  RefreshToken: 'Token de sesión',
  Resolution: 'Resolución',
  ResponseScale: 'Escala de respuesta',
  Role: 'Rol',
  ScheduleActivity: 'Actividad del cronograma',
  Semester: 'Semestre',
  Session: 'Sesión',
  SessionAttendees: 'Asistentes de sesión',
  SessionConvocation: 'Convocatoria de sesión',
  Stakeholder: 'Constituyente',
  StakeholderList: 'Lista de constituyentes',
  StakeholderListImport: 'Importación de lista',
  StakeholderListMember: 'Miembro de lista',
  Student: 'Estudiante',
  StudentRecord: 'Registro de estudiante',
  StudyPlan: 'Plan de estudios',
  Survey: 'Encuesta',
  SurveyQuestion: 'Pregunta de encuesta',
  SurveyResponse: 'Respuesta de encuesta',
  SurveySection: 'Sección de encuesta',
  Template: 'Plantilla',
  TemplateVersion: 'Versión de plantilla',
  User: 'Usuario',
};

const FIELD_LABELS: Readonly<Record<string, string>> = {
  id: 'Identificador',
  code: 'Código',
  name: 'Nombre',
  fullName: 'Nombre completo',
  names: 'Nombres',
  firstSurname: 'Apellido paterno',
  secondSurname: 'Apellido materno',
  email: 'Correo electrónico',
  dni: 'DNI',
  ruc: 'RUC',
  mobile: 'Celular',
  degree: 'Grado',
  position: 'Cargo',
  status: 'Estado',
  type: 'Tipo',
  sourceType: 'Tipo de origen',
  attributeResultId: 'Resultado de origen',
  minutesId: 'Acta de origen',
  description: 'Descripción',
  statement: 'Enunciado',
  deadline: 'Plazo',
  resources: 'Recursos',
  goals: 'Metas',
  responsibleMemberId: 'Responsable',
  planId: 'Plan de mejora',
  resolutionId: 'Resolución',
  programId: 'Programa',
  semesterId: 'Semestre',
  catalogVersionId: 'Versión de catálogo',
  templateVersionId: 'Versión de plantilla',
  year: 'Año',
  sequence: 'Secuencia',
  number: 'Número',
  order: 'Orden',
  cycle: 'Ciclo',
  credits: 'Créditos',
  issuedOn: 'Fecha de emisión',
  startedAt: 'Fecha de inicio',
  completedAt: 'Fecha de fin',
  submittedAt: 'Fecha de envío',
  approvedAt: 'Fecha de aprobación',
  createdAt: 'Fecha de creación',
  updatedAt: 'Última actualización',
  periodStart: 'Inicio del periodo',
  periodEnd: 'Fin del periodo',
  startDate: 'Fecha de inicio',
  endDate: 'Fecha de fin',
  value: 'Valor',
  target: 'Meta',
  weight: 'Peso',
  progressPercent: 'Avance (%)',
  comment: 'Comentario',
  summary: 'Resumen',
  results: 'Resultados',
  assessment: 'Valoración del impacto',
  voidReason: 'Motivo de anulación',
  returnComment: 'Observación de devolución',
  failureReason: 'Motivo del fallo',
  fileName: 'Archivo',
  sizeBytes: 'Tamaño (bytes)',
  actionCount: 'Cantidad de acciones',
  attributeIds: 'Atributos del graduado',
  objectiveIds: 'Objetivos educacionales',
  actionIds: 'Acciones incluidas',
  evidences: 'Evidencias',
  active: 'Activo',
  isActive: 'Activo',
  enabled: 'Habilitado',
  meetsTarget: 'Cumple la meta',
  incomplete: 'Incompleto',
  scope: 'Alcance',
  permission: 'Permiso',
  role: 'Rol',
};

const ENUM_VALUE_LABELS: Readonly<Record<string, string>> = {
  ATTRIBUTE_RESULT: 'Resultado de AG',
  MINUTES: 'Acta',
  EDUCATIONAL_OBJECTIVE: 'Objetivos educacionales',
  GRADUATE_ATTRIBUTE: 'Atributos del graduado',
  IMPROVEMENT_PLAN: 'Plan de mejora',
  TOOL_MISSING: 'No se encontró pg_dump',
  STORAGE_NOT_WRITABLE: 'Carpeta de respaldos sin escritura',
  DATABASE_UNREACHABLE: 'Sin conexión a la base de datos',
  DUMP_FAILED: 'Falló el volcado',
  TIMEOUT: 'Tiempo agotado',
  INTERRUPTED: 'Interrumpido',
  AUTOMATIC: 'Automático',
  MANUAL: 'Manual',
  DIRECT: 'Directa',
  INDIRECT: 'Indirecta',
  GLOBAL: 'Global',
  OWN: 'Propio',
  PRESIDENT: 'Presidente',
  MEMBER: 'Miembro',
  ADVISORY_BOARD: 'Comité Consultivo',
  EMPLOYER: 'Empleador',
  GRADUATE: 'Graduado',
  TEACHER: 'Docente',
  STUDENT: 'Estudiante',
  RUBRIC: 'Rúbrica',
  CHECKLIST: 'Lista de cotejo',
  OBSERVATION_GUIDE: 'Guía de observación',
};

/** Traduce un tipo de entidad técnica a su nombre en español o marca «sin traducir». */
export function labelEntityType(entity: string): string {
  return ENTITY_TYPE_LABELS[entity] ?? `${entity} (sin traducir)`;
}

/** Traduce un campo de auditoría a español o conserva su nombre técnico marcado «sin traducir». */
export function labelAuditField(_entity: string, field: string): string {
  return FIELD_LABELS[field] ?? `${field} (sin traducir)`;
}

/** Formatea un valor de auditoría en español (estados, booleanos, fechas, números y listas). */
export function formatAuditValue(field: string, value: unknown): string {
  if (value === null || value === undefined) {
    return '—';
  }
  if (typeof value === 'boolean') {
    return value ? 'Sí' : 'No';
  }
  if (typeof value === 'number') {
    return NUMBER_FORMAT.format(value);
  }
  if (typeof value === 'string') {
    if (value in STATUS) {
      return STATUS[value as StatusKey].label;
    }
    if (value in ENUM_VALUE_LABELS) {
      return ENUM_VALUE_LABELS[value]!;
    }
    if (ISO_DATE_PATTERN.test(value)) {
      return formatDate(value);
    }
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return '—';
    }
    return value.map((item) => formatAuditValue(field, item)).join(', ');
  }
  return JSON.stringify(value);
}

export interface AuditSnapshotDiffRow {
  readonly field: string;
  readonly before: unknown;
  readonly after: unknown;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function areValuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (typeof a !== typeof b || a === null || b === null) {
    return false;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => areValuesEqual(item, b[index]));
  }
  if (isPlainRecord(a) && isPlainRecord(b)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    return keysA.length === keysB.length && keysA.every((key) => areValuesEqual(a[key], b[key]));
  }
  return false;
}

/**
 * Compara los snapshots `before` y `after` de un registro de auditoría y devuelve únicamente los
 * campos que cambiaron (en altas solo `after`; en bajas solo `before`).
 */
export function diffAuditSnapshots(
  before: unknown,
  after: unknown,
): readonly AuditSnapshotDiffRow[] {
  const beforeObj = isPlainRecord(before) ? before : null;
  const afterObj = isPlainRecord(after) ? after : null;

  if (!beforeObj && !afterObj) {
    return [];
  }

  if (!beforeObj && afterObj) {
    return Object.keys(afterObj).map((field) => ({
      field,
      before: undefined,
      after: afterObj[field],
    }));
  }

  if (beforeObj && !afterObj) {
    return Object.keys(beforeObj).map((field) => ({
      field,
      before: beforeObj[field],
      after: undefined,
    }));
  }

  const allKeys = new Set([...Object.keys(beforeObj!), ...Object.keys(afterObj!)]);
  const rows: AuditSnapshotDiffRow[] = [];
  for (const field of allKeys) {
    const prev = beforeObj![field];
    const next = afterObj![field];
    if (!areValuesEqual(prev, next)) {
      rows.push({ field, before: prev, after: next });
    }
  }
  return rows;
}
