/**
 * Exige `auditoria.ver` con alcance Global antes de leer la auditoría (RS-002, RS-044).
 * Lanza `ForbiddenError` y registra la denegación si el actor no lo tiene.
 */
export interface AuditAccessChecker {
  assertAllowed(params: {
    actorId: string;
    permission: 'auditoria.ver';
    scope: 'GLOBAL';
    meta?: { method?: string; route?: string };
  }): Promise<void>;
}
