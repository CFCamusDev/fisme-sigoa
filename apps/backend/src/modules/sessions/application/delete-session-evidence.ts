import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  SessionEvidenceFrozenError,
  SessionEvidenceNotFoundError,
  SessionNotFoundError,
} from '../domain/errors/index.js';
import type {
  SessionEvidenceFreezeChecker,
  SessionEvidenceRepository,
  SessionEvidenceStorage,
  SessionPermissionChecker,
  SessionProcessExecutionReader,
  SessionRepository,
} from '../domain/ports/index.js';
import type { DeleteSessionEvidenceCommand } from './delete-session-evidence.types.js';
import { discardEvidenceFileQuietly, type SessionEvidenceLogger } from './discard-evidence-file.js';
import { assertSessionEditableForEvidence } from './session-evidence-guard.js';

export interface DeleteSessionEvidenceDependencies {
  readonly sessionRepository: Pick<SessionRepository, 'findByIdForUpdate'>;
  readonly processExecutionReader: SessionProcessExecutionReader;
  readonly evidenceRepository: Pick<SessionEvidenceRepository, 'findById' | 'deleteById'>;
  readonly freezeChecker: SessionEvidenceFreezeChecker;
  readonly evidenceStorage: SessionEvidenceStorage;
  readonly permissionChecker: SessionPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly logger?: SessionEvidenceLogger;
}

/**
 * Elimina una evidencia que aún no tiene valor de acta (HU-041, RS-071): borrado físico auditado,
 * solo mientras la sesión siga editable. De varias eliminaciones simultáneas gana una: `deleteById`
 * informa si borró una fila y las demás reciben `SessionEvidenceNotFoundError`. El archivo se
 * elimina después de confirmar; un fallo del proveedor se registra sin deshacer la eliminación.
 */
export class DeleteSessionEvidenceUseCase {
  constructor(private readonly deps: DeleteSessionEvidenceDependencies) {}

  async execute(command: DeleteSessionEvidenceCommand): Promise<void> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'sesion.editar',
      scope: 'GLOBAL',
    });

    const publicId = await this.deps.unitOfWork.run(async () => {
      const evidence = await this.deps.evidenceRepository.findById(command.evidenceId);
      if (!evidence) {
        throw new SessionEvidenceNotFoundError(command.evidenceId);
      }

      const session = await this.deps.sessionRepository.findByIdForUpdate(evidence.sessionId);
      if (!session) {
        throw new SessionNotFoundError(evidence.sessionId);
      }
      await assertSessionEditableForEvidence(session, this.deps.processExecutionReader);

      const frozenIds = await this.deps.freezeChecker.findFrozenIds([evidence.id]);
      if (frozenIds.has(evidence.id)) {
        throw new SessionEvidenceFrozenError();
      }
      await this.deps.freezeChecker.releaseVoidedLinks(evidence.id);

      const deleted = await this.deps.evidenceRepository.deleteById(evidence.id);
      if (!deleted) {
        throw new SessionEvidenceNotFoundError(command.evidenceId);
      }

      // Un borrado físico se audita como VOID con el estado anterior (precedente: save-schedule).
      await this.deps.auditLogger.log({
        action: 'VOID',
        entity: 'Evidence',
        entityId: evidence.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: evidence.snapshot(),
        after: null,
      });

      return evidence.file?.publicId ?? null;
    });

    // Una evidencia por enlace no tiene archivo que descartar.
    if (publicId) {
      await discardEvidenceFileQuietly(this.deps.evidenceStorage, publicId, this.deps.logger);
    }
  }
}
