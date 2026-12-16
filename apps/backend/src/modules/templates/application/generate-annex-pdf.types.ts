import type { TemplateRenderData } from '../domain/policies/template-renderer.js';

export interface AnnexAuditSubject {
  readonly entity: string;
  readonly entityId: string;
  readonly metadata?: Readonly<Record<string, string | number>>;
}

export interface GenerateAnnexPdfCommand {
  readonly actorId: string;
  readonly ip?: string;
  readonly annexCode?: string;
  readonly templateVersionId?: string;
  readonly data?: Partial<TemplateRenderData>;
  readonly subject?: AnnexAuditSubject;
  readonly fileLabel?: string;
  /**
   * El llamador ya verificó `documento.descargar` sobre el recurso del anexo (alcance propio del
   * Docente, HU-060). Omite solo la comprobación global; el resto del flujo no cambia.
   */
  readonly permissionVerifiedOnResource?: boolean;
  /**
   * Fecha determinista del documento (p. ej. fecha de congelamiento de revisión del acta).
   * Cuando se envía junto con `deterministicSeed`, fija el pie de página, los proveedores y la
   * normalización de metadatos del PDF resultante.
   */
  readonly documentDate?: Date;
  /**
   * Semilla determinista para normalizar `/ID` y metadatos equivalentes cuando se usa `documentDate`.
   */
  readonly deterministicSeed?: string;
}

export interface GenerateAnnexPdfResult {
  readonly pdf: Buffer;
  readonly fileName: string;
  readonly templateCode: string;
  readonly versionNumber: number;
}
