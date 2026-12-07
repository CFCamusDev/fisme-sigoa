import type { AlignmentRenderData } from '../policies/build-alignment-render-data.js';

export interface GenerateAlignmentMatrixPdfInput {
  readonly actorId: string;
  readonly ip?: string;
  readonly data: AlignmentRenderData;
  readonly fileLabel: string;
  readonly subject: {
    readonly entity: 'AlignmentMatrix';
    readonly entityId: string;
    readonly metadata: Readonly<Record<string, string | number>>;
  };
}

export interface GeneratedAlignmentMatrixPdf {
  readonly pdf: Buffer;
  readonly fileName: string;
}

export interface AlignmentMatrixPdfGenerator {
  generate(input: GenerateAlignmentMatrixPdfInput): Promise<GeneratedAlignmentMatrixPdf>;
}
