import type { MinutesCatalogTarget } from '../policies/minutes-edit.js';

export interface MinutesCatalogReader {
  /** OE y AG del catálogo vigente (aprobado) del programa; vacío si no hay catálogo aprobado. */
  listTargets(programId: string): Promise<readonly MinutesCatalogTarget[]>;
}
