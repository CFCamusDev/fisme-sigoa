import type { BackupJobScheduler } from '../domain/ports/backup-job-scheduler.js';

/**
 * Ejecuta el trabajo fuera de la petición y conserva las promesas en vuelo para poder esperarlas
 * (`drain`) al apagar el servidor o al terminar una prueba. El trabajo no debe lanzar; si lo hace
 * se descarta para que no quede un rechazo sin manejar.
 */
export class InProcessBackupJobScheduler implements BackupJobScheduler {
  private readonly inFlight = new Set<Promise<void>>();

  schedule(job: () => Promise<void>): void {
    const running = Promise.resolve()
      .then(job)
      .catch(() => undefined)
      .finally(() => {
        this.inFlight.delete(running);
      });
    this.inFlight.add(running);
  }

  get pending(): number {
    return this.inFlight.size;
  }

  async drain(): Promise<void> {
    while (this.inFlight.size > 0) {
      await Promise.allSettled([...this.inFlight]);
    }
  }
}
