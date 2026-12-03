import {
  EVIDENCE_DESCRIPTION_MAX_LENGTH,
  EVIDENCE_FILE_NAME_MAX_LENGTH,
  type EvidenceKind,
} from '@sigoa/shared';
import { InvalidSessionEvidenceError } from '../errors/invalid-session-evidence-error.js';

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

const IMAGE_MIME_TYPES: readonly string[] = ['image/jpeg', 'image/png'];
const PDF_MIME_TYPE = 'application/pdf';

/**
 * Evidencia de una sesión: foto, captura o PDF guardado en el almacenamiento de archivos
 * (HU-041, RF-041, RS-072). La coherencia entre el tipo y el formato real la fija esta entidad.
 */
export class SessionEvidence {
  private constructor(private readonly props: SessionEvidenceProps) {}

  static create(input: SessionEvidenceProps): SessionEvidence {
    const description = input.description.trim();
    if (description.length === 0) {
      throw new InvalidSessionEvidenceError('La descripción de la evidencia es obligatoria.');
    }
    if (description.length > EVIDENCE_DESCRIPTION_MAX_LENGTH) {
      throw new InvalidSessionEvidenceError(
        `La descripción no puede superar los ${EVIDENCE_DESCRIPTION_MAX_LENGTH} caracteres.`,
      );
    }

    const fileName = input.fileName.trim();
    if (fileName.length === 0 || fileName.length > EVIDENCE_FILE_NAME_MAX_LENGTH) {
      throw new InvalidSessionEvidenceError(
        `El nombre del archivo debe tener entre 1 y ${EVIDENCE_FILE_NAME_MAX_LENGTH} caracteres.`,
      );
    }

    const isImageKind = input.kind === 'PHOTO' || input.kind === 'SCREENSHOT';
    const mimeType = input.file.mimeType;
    if (isImageKind && !IMAGE_MIME_TYPES.includes(mimeType)) {
      throw new InvalidSessionEvidenceError('Una foto o captura debe ser una imagen JPG o PNG.');
    }
    if (input.kind === 'PDF' && mimeType !== PDF_MIME_TYPE) {
      throw new InvalidSessionEvidenceError('Una evidencia de tipo PDF debe ser un archivo PDF.');
    }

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
