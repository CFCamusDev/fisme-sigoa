export interface AutomaticBackupFile {
  readonly fileName: string;
  readonly sizeBytes: number;
  readonly modifiedAt: Date;
}

export interface BackupFileContent {
  readonly sizeBytes: number;
  readonly stream: NodeJS.ReadableStream;
}

/** Acceso a los archivos de backup (manuales y automáticos). El nombre nunca viene del cliente. */
export interface BackupFileStore {
  exists(fileName: string): Promise<boolean>;
  /** Abre el archivo para transmitirlo; `null` si ya no existe (retención). */
  open(fileName: string): Promise<BackupFileContent | null>;
  /** Archivos de `postgres-backup-local` presentes en el volumen de backups. */
  listAutomatic(): Promise<AutomaticBackupFile[]>;
  /** Huella SHA-256 calculada por flujo asíncrono. */
  computeSha256(fileName: string): Promise<string>;
}
