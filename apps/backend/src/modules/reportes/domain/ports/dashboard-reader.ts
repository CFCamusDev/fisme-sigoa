import type { ActivityWindow } from '../policies/activity-window.js';
import type {
  CourseMeasurementStatus,
  ExecutionStatus,
  ImprovementActionStatus,
  StatusCount,
} from '../policies/status-counts.js';

export interface DashboardSemester {
  readonly id: string;
  readonly code: string;
}

export interface DashboardActivityRow {
  readonly id: string;
  readonly executionId: string;
  readonly executionName: string;
  readonly number: number;
  readonly activity: string;
  readonly responsible: string;
  /** `AAAA-MM-DD`. */
  readonly endDate: string;
}

export interface DashboardActivitySummary {
  readonly overdue: number;
  readonly upcoming: number;
  /** Más antiguas primero; a lo sumo `limit`. */
  readonly overdueItems: readonly DashboardActivityRow[];
  readonly upcomingItems: readonly DashboardActivityRow[];
}

export interface DashboardSurveyRow {
  readonly surveyId: string;
  readonly title: string;
  readonly status: 'DRAFT' | 'PUBLISHED' | 'CLOSED';
  readonly invited: number;
  readonly answered: number;
}

export interface DashboardAttributeRow {
  readonly attributeId: string;
  readonly code: string;
  readonly name: string;
  readonly combinedAchievement: number;
  readonly target: number;
  readonly meetsTarget: boolean;
  readonly incomplete: boolean;
}

export interface DashboardOwnCourses {
  readonly offeringCount: number;
  readonly measurementsByStatus: readonly StatusCount<CourseMeasurementStatus>[];
}

/** Modelo de lectura del dashboard: consultas agregadas, sin efectos (RF-069, RS-064). */
export interface DashboardReader {
  /**
   * Semestre pedido por código; sin código, el más reciente con resultados de AG (o, si ninguno
   * tiene, el más reciente). `null` si no existe ninguno.
   */
  resolveSemester(code: string | undefined): Promise<DashboardSemester | null>;

  countExecutionsByStatus(): Promise<readonly StatusCount<ExecutionStatus>[]>;

  /** Actividades no completadas de ejecuciones vivas (ni Cerradas ni Anuladas). */
  summarizeActivities(params: {
    window: ActivityWindow;
    limit: number;
  }): Promise<DashboardActivitySummary>;

  /** Las encuestas Publicadas o Cerradas más recientes. */
  listSurveyParticipation(limit: number): Promise<readonly DashboardSurveyRow[]>;

  /** Versión vigente (la mayor) del resultado de cada AG del semestre. */
  listAttributeAchievement(semesterId: string): Promise<readonly DashboardAttributeRow[]>;

  /** Con `responsibleUserId`, solo las acciones cuyo responsable es ese usuario. */
  countImprovementActionsByStatus(filter: {
    responsibleUserId?: string;
  }): Promise<readonly StatusCount<ImprovementActionStatus>[]>;

  /** Cursos del semestre donde el usuario es docente y sus mediciones por estado. */
  summarizeOwnCourses(params: {
    teacherId: string;
    semesterId: string | null;
  }): Promise<DashboardOwnCourses>;
}
