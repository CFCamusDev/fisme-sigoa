export interface BackupRunResult {
  readonly sizeBytes: number;
  readonly sha256: string;
}

/**
 * Genera el volcado de la base de datos con el nombre dado (RS-075). El adaptador real usa
 * `pg_dump` fuera del ciclo de la petición; los errores se traducen a `BackupRunFailedError`.
 */
export interface BackupRunner {
  run(input: { fileName: string }): Promise<BackupRunResult>;
}
