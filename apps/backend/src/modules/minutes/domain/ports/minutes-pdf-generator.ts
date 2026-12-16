import type { MinutesRenderData } from '../policies/build-minutes-render-data.js';

export interface GenerateMinutesPdfInput {
  readonly actorId: string;
  readonly ip?: string;
  readonly templateVersionId: string;
  readonly data: MinutesRenderData;
  readonly fileLabel: string;
  readonly subject: {
    readonly entity: 'Minutes';
    readonly entityId: string;
    readonly metadata: Readonly<Record<string, string | number>>;
  };
  readonly documentDate?: Date;
  readonly deterministicSeed?: string;
}

export interface GeneratedMinutesPdf {
  readonly pdf: Buffer;
  readonly fileName: string;
  readonly templateCode: string;
  readonly versionNumber: number;
}

/** Puerto para generar el PDF oficial del acta desde su versión de plantilla (RF-047, D3). */
export interface MinutesPdfGenerator {
  generate(input: GenerateMinutesPdfInput): Promise<GeneratedMinutesPdf>;
}
