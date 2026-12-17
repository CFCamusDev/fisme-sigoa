/** Registro técnico mínimo que necesita el módulo; el `Logger` de Pino lo satisface. */
export interface BackupLogger {
  error(context: Record<string, unknown>, message: string): void;
  warn?(context: Record<string, unknown>, message: string): void;
  info?(context: Record<string, unknown>, message: string): void;
}
