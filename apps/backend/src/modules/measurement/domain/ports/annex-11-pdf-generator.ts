import type { Annex11RenderData } from '../policies/build-annex-11-render-data.js';

export interface GenerateAnnex11PdfInput {
  readonly actorId: string;
  readonly ip?: string;
  readonly data: Annex11RenderData;
  readonly fileLabel: string;
  readonly subject: {
    readonly entity: 'CourseMeasurement';
    readonly entityId: string;
    readonly metadata: Readonly<Record<string, string | number>>;
  };
}

export interface GeneratedAnnex11Pdf {
  readonly pdf: Buffer;
  readonly fileName: string;
}

export interface Annex11PdfGenerator {
  generate(input: GenerateAnnex11PdfInput): Promise<GeneratedAnnex11Pdf>;
}
