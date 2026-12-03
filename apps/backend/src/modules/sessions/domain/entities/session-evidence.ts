import type { EvidenceKind } from '@sigoa/shared';
import {
  normalizeEvidenceDescription,
  normalizeEvidenceLink,
  validateEvidenceMetadata,
} from '../policies/evidence-upload-rules.js';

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
  /** Archivo almacenado; `null` en una evidencia por enlace. */
  readonly file: SessionEvidenceFile | null;
  readonly fileName: string | null;
  /** Enlace externo; solo en una evidencia `LINK`. */
  readonly linkUrl: string | null;
  readonly description: string;
  readonly uploadedBy: string;
  readonly createdAt: Date;
}

export interface CreateFileEvidenceInput {
  readonly id: string;
  readonly sessionId: string;
  readonly kind: Exclude<SessionEvidenceKind, 'LINK'>;
  readonly file: SessionEvidenceFile;
  readonly fileName: string;
  readonly description: string;
  readonly uploadedBy: string;
  readonly createdAt: Date;
}

export interface CreateLinkEvidenceInput {
  readonly id: string;
  readonly sessionId: string;
  readonly url: string;
  readonly description: string;
  readonly uploadedBy: string;
  readonly createdAt: Date;
}

/**
 * Evidencia de una sesión: foto, captura o PDF guardado en el almacenamiento de archivos, o un
 * enlace externo (HU-041, RF-041, RS-072). La coherencia entre el tipo y el formato real la fija
 * esta entidad.
 */
export class SessionEvidence {
  private constructor(private readonly props: SessionEvidenceProps) {}

  static create(input: CreateFileEvidenceInput): SessionEvidence {
    const { description, fileName } = validateEvidenceMetadata({
      kind: input.kind,
      mimeType: input.file.mimeType,
      description: input.description,
      fileName: input.fileName,
    });
    return new SessionEvidence({ ...input, description, fileName, linkUrl: null });
  }

  static createLink(input: CreateLinkEvidenceInput): SessionEvidence {
    return new SessionEvidence({
      id: input.id,
      sessionId: input.sessionId,
      kind: 'LINK',
      file: null,
      fileName: null,
      linkUrl: normalizeEvidenceLink(input.url),
      description: normalizeEvidenceDescription(input.description),
      uploadedBy: input.uploadedBy,
      createdAt: input.createdAt,
    });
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
  get file(): SessionEvidenceFile | null {
    return this.props.file;
  }
  get fileName(): string | null {
    return this.props.fileName;
  }
  get linkUrl(): string | null {
    return this.props.linkUrl;
  }
  /** Dirección para abrir la evidencia: la del archivo almacenado o el enlace externo. */
  get url(): string {
    return this.props.file?.url ?? this.props.linkUrl ?? '';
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
      linkUrl: this.props.linkUrl,
      publicId: this.props.file?.publicId ?? null,
      mimeType: this.props.file?.mimeType ?? null,
      sizeBytes: this.props.file?.sizeBytes ?? null,
      sha256: this.props.file?.sha256 ?? null,
      uploadedBy: this.props.uploadedBy,
    };
  }
}
