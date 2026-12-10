/**
 * Exige `backup.ejecutar` o `backup.descargar` con alcance Global antes de operar (RS-002).
 * Lanza `ForbiddenError` y registra la denegación si el actor no lo tiene.
 */
export interface BackupAccessChecker {
  assertAllowed(params: {
    actorId: string;
    permission: 'backup.ejecutar' | 'backup.descargar';
    scope: 'GLOBAL';
    meta?: { method?: string; route?: string };
  }): Promise<void>;
}
