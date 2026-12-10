export interface DashboardClock {
  /** Instante actual. */
  now(): Date;
  /** Fecha de hoy en la zona del programa (`AAAA-MM-DD`). */
  today(): string;
}
