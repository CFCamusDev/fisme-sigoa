import { randomUUID } from 'node:crypto';
import {
  EVIDENCE_ALLOWED_MIME_TYPES,
  EVIDENCE_MAX_BYTES,
  EVIDENCE_MAX_PER_SESSION,
  type SessionEvidenceDto,
} from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { validateFile } from '../../../shared/storage/file-validator.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { SessionEvidence } from '../domain/entities/session-evidence.js';
import { SessionEvidenceLimitReachedError, SessionNotFoundError } from '../domain/errors/index.js';
import { validateEvidenceMetadata } from '../domain/policies/evidence-upload-rules.js';
import type {
  SessionEvidenceRepository,
  SessionEvidenceStorage,
  SessionPermissionChecker,
  SessionProcessExecutionReader,
  SessionRepository,
} from '../domain/ports/index.js';
import { buildSessionEvidenceDto } from './session-evidence-dto.js';
import { assertSessionEditableForEvidence } from './session-evidence-guard.js';
import type { UploadSessionEvidenceCommand } from './upload-session-evidence.types.js';

export interface SessionEvidenceLogger {
  error(obj: Record<string, unknown>, message: string): void;
}

export interface UploadSessionEvidenceDependencies {
  readonly sessionRepository: Pick<SessionRepository, 'findById' | 'findByIdForUpdate'>;
  readonly processExecutionReader: SessionProcessExecutionReader;
  readonly evidenceRepository: Pick<SessionEvidenceRepository, 'save' | 'countBySession'>;
  readonly evidenceStorage: SessionEvidenceStorage;
  readonly permissionChecker: SessionPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly logger?: SessionEvidenceLogger;
  readonly idGenerator?: () => string;
  readonly clock?: () => Date;
  /** Tope por sesión; se inyecta solo en pruebas (por defecto, `EVIDENCE_MAX_PER_SESSION`). */
  readonly maxPerSession?: number;
}

/**
 * Sube una evidencia (foto, captura o PDF) de la sesión (HU-041, RF-041, RS-072, RNF-013).
 * El archivo se sube antes de la transacción y se descarta si esta falla (D9); la sesión se
 * bloquea dentro de la transacción para que el tope por sesión no se rebase en subidas simultáneas.
 */
export class UploadSessionEvidenceUseCase {
  private readonly idGenerator: () => string;
  private readonly clock: () => Date;
  private readonly maxPerSession: number;

  constructor(private readonly deps: UploadSessionEvidenceDependencies) {
    this.idGenerator = deps.idGenerator ?? randomUUID;
    this.clock = deps.clock ?? (() => new Date());
    this.maxPerSession = deps.maxPerSession ?? EVIDENCE_MAX_PER_SESSION;
  }

  async execute(command: UploadSessionEvidenceCommand): Promise<SessionEvidenceDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'sesion.editar',
      scope: 'GLOBAL',
    });

    // Formato real del archivo y metadatos, antes de tocar la red.
    validateFile(
      { content: command.content, originalName: command.fileName, mimeType: command.mimeType },
      { allowedMimeTypes: EVIDENCE_ALLOWED_MIME_TYPES, maxBytes: EVIDENCE_MAX_BYTES },
    );
    const metadata = validateEvidenceMetadata({
      kind: command.kind,
      mimeType: command.mimeType,
      description: command.description,
      fileName: command.fileName,
    });

    // Comprobación previa (barata) para no subir un archivo que se va a rechazar.
    const session = await this.deps.sessionRepository.findById(command.sessionId);
    if (!session) {
      throw new SessionNotFoundError(command.sessionId);
    }
    await assertSessionEditableForEvidence(session, this.deps.processExecutionReader);
    if ((await this.deps.evidenceRepository.countBySession(session.id)) >= this.maxPerSession) {
      throw new SessionEvidenceLimitReachedError(this.maxPerSession);
    }

    const file = await this.deps.evidenceStorage.upload({
      content: command.content,
      originalName: metadata.fileName,
      mimeType: command.mimeType,
    });

    try {
      return await this.deps.unitOfWork.run(async () => {
        const locked = await this.deps.sessionRepository.findByIdForUpdate(command.sessionId);
        if (!locked) {
          throw new SessionNotFoundError(command.sessionId);
        }
        await assertSessionEditableForEvidence(locked, this.deps.processExecutionReader);
        if ((await this.deps.evidenceRepository.countBySession(locked.id)) >= this.maxPerSession) {
          throw new SessionEvidenceLimitReachedError(this.maxPerSession);
        }

        const evidence = SessionEvidence.create({
          id: this.idGenerator(),
          sessionId: locked.id,
          kind: command.kind,
          file,
          fileName: metadata.fileName,
          description: metadata.description,
          uploadedBy: command.actorId,
          createdAt: this.clock(),
        });

        await this.deps.evidenceRepository.save(evidence);
        await this.deps.auditLogger.log({
          action: 'CREATE',
          entity: 'Evidence',
          entityId: evidence.id,
          actor: command.actorId,
          ip: command.ip ?? undefined,
          before: null,
          after: evidence.snapshot(),
        });

        return buildSessionEvidenceDto(evidence);
      });
    } catch (error) {
      await this.discardQuietly(file.publicId);
      throw error;
    }
  }

  /** Compensación: un fallo al descartar no tapa el error original; queda el `publicId` en el log. */
  private async discardQuietly(publicId: string): Promise<void> {
    try {
      await this.deps.evidenceStorage.discard(publicId);
    } catch (discardError) {
      this.deps.logger?.error(
        { publicId, error: discardError instanceof Error ? discardError.message : 'unknown' },
        'No se pudo descartar el archivo de una evidencia no confirmada',
      );
    }
  }
}
