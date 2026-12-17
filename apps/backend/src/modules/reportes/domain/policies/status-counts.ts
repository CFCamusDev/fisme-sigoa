export interface StatusCount<TStatus extends string> {
  readonly status: TStatus;
  readonly count: number;
}

export const EXECUTION_STATUS_ORDER = [
  'PLANNED',
  'IN_PROGRESS',
  'CONSOLIDATING',
  'PENDING_APPROVAL',
  'CLOSED',
  'VOIDED',
] as const;
export type ExecutionStatus = (typeof EXECUTION_STATUS_ORDER)[number];

export const IMPROVEMENT_ACTION_STATUS_ORDER = [
  'IDENTIFIED',
  'APPROVED',
  'IN_PROGRESS',
  'IMPLEMENTED',
  'EVALUATED',
] as const;
export type ImprovementActionStatus = (typeof IMPROVEMENT_ACTION_STATUS_ORDER)[number];

export const COURSE_MEASUREMENT_STATUS_ORDER = ['IN_PROGRESS', 'SENT', 'REVIEWED'] as const;
export type CourseMeasurementStatus = (typeof COURSE_MEASUREMENT_STATUS_ORDER)[number];

/** Devuelve todos los estados en orden fijo, con 0 para los que no tienen filas. */
export function completeStatusCounts<TStatus extends string>(
  order: readonly TStatus[],
  rows: readonly StatusCount<TStatus>[],
): StatusCount<TStatus>[] {
  return order.map((status) => ({
    status,
    count: rows.filter((row) => row.status === status).reduce((sum, row) => sum + row.count, 0),
  }));
}
