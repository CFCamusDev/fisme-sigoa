import type { EvidenceKind } from '@sigoa/shared';
import { validateEvidenceMetadata } from '../policies/evidence-upload-rules.js';

export type SessionEvidenceKind = EvidenceKind;

export interface SessionEvidenceFile {
  readonly provider: string;
  readonly publicId: string;
  readonly url: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly sha256: string;
}

export interface SessionEvidenceProps {
  readonly id: string;
  readonly sessionId: string;
  readonly kind: SessionEvidenceKind;
  readonly file: SessionEvidenceFile;
  readonly fileName: string;
  readonly description: string;
  readonly uploadedBy: string;
  readonly createdAt: Date;
}

/**
 * Evidencia de una sesión: foto, captura o PDF guardado en el almacenamiento de archivos
 * (HU-041, RF-041, RS-072). La coherencia entre el tipo y el formato real la fija esta entidad.
 */
export class SessionEvidence {
  private constructor(private readonly props: SessionEvidenceProps) {}

  static create(input: SessionEvidenceProps): SessionEvidence {
    const { description, fileName } = validateEvidenceMetadata({
      kind: input.kind,
      mimeType: input.file.mimeType,
      description: input.description,
      fileName: input.fileName,
    });
    return new SessionEvidence({ ...input, description, fileName });
  }

  /** Reconstruye una evidencia ya persistida sin volver a validar. */
  static restore(props: SessionEvidenceProps): SessionEvidence {
    return new SessionEvidence(props);
  }

  get id(): string {
    return this.props.id;
  }
  get sessionId(): string {
    return this.props.sessionId;
  }
  get kind(): SessionEvidenceKind {
    return this.props.kind;
  }
  get file(): SessionEvidenceFile {
    return this.props.file;
  }
  get fileName(): string {
    return this.props.fileName;
  }
  get description(): string {
    return this.props.description;
  }
  get uploadedBy(): string {
    return this.props.uploadedBy;
  }
  get createdAt(): Date {
    return this.props.createdAt;
  }

  /** Estado para la auditoría: metadatos y hash, nunca el contenido del archivo. */
  snapshot(): Record<string, unknown> {
    return {
      id: this.props.id,
      sessionId: this.props.sessionId,
      kind: this.props.kind,
      fileName: this.props.fileName,
      description: this.props.description,
      publicId: this.props.file.publicId,
      mimeType: this.props.file.mimeType,
      sizeBytes: this.props.file.sizeBytes,
      sha256: this.props.file.sha256,
      uploadedBy: this.props.uploadedBy,
    };
  }
}
