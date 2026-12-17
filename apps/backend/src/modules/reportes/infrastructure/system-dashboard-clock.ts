import type { DashboardClock } from '../domain/ports/clock.js';

const PROGRAM_TIME_ZONE = 'America/Lima';

/** Reloj del sistema; «hoy» se calcula en la zona del programa (D7 del plan). */
export class SystemDashboardClock implements DashboardClock {
  now(): Date {
    return new Date();
  }

  today(): string {
    // `en-CA` formatea como AAAA-MM-DD.
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: PROGRAM_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(this.now());
  }
}
