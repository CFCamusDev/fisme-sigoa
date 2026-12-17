/**
 * Desacopla de la petición el trabajo largo del backup. El adaptador de producción mantiene las
 * promesas en vuelo y las espera al apagar; el trabajo nunca debe lanzar (registra sus errores).
 */
export interface BackupJobScheduler {
  schedule(job: () => Promise<void>): void;
}
