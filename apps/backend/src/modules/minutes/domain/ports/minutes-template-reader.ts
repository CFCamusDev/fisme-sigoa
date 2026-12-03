export interface MinutesTemplateVersionSummary {
  readonly id: string;
  readonly number: number;
  readonly templateCode: string;
  readonly templateName: string;
}

export interface MinutesTemplateReader {
  /** Versión PUBLICADA más reciente de la plantilla con ese código; `null` si no hay ninguna. */
  findPublishedByCode(code: string): Promise<MinutesTemplateVersionSummary | null>;
  findVersionSummary(versionId: string): Promise<MinutesTemplateVersionSummary | null>;
}
