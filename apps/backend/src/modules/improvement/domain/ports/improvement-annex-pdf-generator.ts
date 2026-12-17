import type { Annex4RenderData } from '../policies/build-annex-4-render-data.js';

export interface GenerateImprovementAnnexPdfInput {
  readonly actorId: string;
  readonly ip?: string | undefined;
  readonly data: Annex4RenderData;
  readonly fileLabel: string;
  readonly subject: {
    readonly entity: 'ImprovementPlan';
    readonly entityId: string;
    readonly metadata: Readonly<Record<string, string | number>>;
  };
}

export interface GeneratedImprovementAnnexPdf {
  readonly pdf: Buffer;
  readonly fileName: string;
}

export interface ImprovementAnnexPdfGenerator {
  generate(input: GenerateImprovementAnnexPdfInput): Promise<GeneratedImprovementAnnexPdf>;
}
