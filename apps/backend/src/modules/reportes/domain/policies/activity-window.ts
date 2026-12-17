const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export interface ActivityWindow {
  /** Hoy (`AAAA-MM-DD`): vencida es toda actividad con fecha fin anterior. */
  readonly today: string;
  /** Último día de la ventana de próximas (`AAAA-MM-DD`), inclusive. */
  readonly until: string;
}

/** Calcula la ventana de próximas a partir de «hoy» con aritmética de fechas en UTC. */
export function buildActivityWindow(today: string, upcomingDays: number): ActivityWindow {
  if (!DATE_ONLY.test(today) || !Number.isInteger(upcomingDays) || upcomingDays < 1) {
    throw new RangeError('Fecha u horizonte de actividades inválido.');
  }
  const start = new Date(`${today}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime())) {
    throw new RangeError('Fecha de hoy inválida.');
  }
  const until = new Date(start.getTime() + upcomingDays * DAY_MS);
  return { today, until: until.toISOString().slice(0, 10) };
}

export type ActivityKind = 'OVERDUE' | 'UPCOMING';

/**
 * Clasifica una actividad no completada por su fecha fin. Sin fecha o fuera de la ventana no se
 * clasifica (`null`). Las fechas `AAAA-MM-DD` se comparan como texto.
 */
export function classifyActivity(
  endDate: string | null,
  window: ActivityWindow,
): ActivityKind | null {
  if (endDate === null) {
    return null;
  }
  if (endDate < window.today) {
    return 'OVERDUE';
  }
  return endDate <= window.until ? 'UPCOMING' : null;
}
