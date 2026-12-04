import { randomUUID } from 'node:crypto';
import { EVIDENCE_MAX_PER_SESSION, type SessionEvidenceDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { SessionEvidence } from '../domain/entities/session-evidence.js';
import { SessionEvidenceLimitReachedError, SessionNotFoundError } from '../domain/errors/index.js';
import type {
  SessionEvidenceRepository,
  SessionPermissionChecker,
  SessionProcessExecutionReader,
  SessionRepository,
} from '../domain/ports/index.js';
import { buildSessionEvidenceDto } from './session-evidence-dto.js';
import { assertSessionEditableForEvidence } from './session-evidence-guard.js';

export interface AddSessionEvidenceLinkCommand {
  readonly actorId: string;
  readonly ip?: string | null;
  readonly sessionId: string;
  readonly url: string;
  readonly description: string;
}

export interface AddSessionEvidenceLinkDependencies {
  readonly sessionRepository: Pick<SessionRepository, 'findByIdForUpdate'>;
  readonly processExecutionReader: SessionProcessExecutionReader;
  readonly evidenceRepository: Pick<SessionEvidenceRepository, 'save' | 'countBySession'>;
  readonly permissionChecker: SessionPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly idGenerator?: () => string;
  readonly clock?: () => Date;
  /** Tope por sesión; se inyecta solo en pruebas (por defecto, `EVIDENCE_MAX_PER_SESSION`). */
  readonly maxPerSession?: number;
}

/**
 * Registra un enlace como evidencia de la sesión (HU-041, RF-041). No hay archivo que subir: todo
 * ocurre en una transacción con la sesión bloqueada, igual que la subida, para respetar el tope.
 */
export class AddSessionEvidenceLinkUseCase {
  private readonly idGenerator: () => string;
  private readonly clock: () => Date;
  private readonly maxPerSession: number;

  constructor(private readonly deps: AddSessionEvidenceLinkDependencies) {
    this.idGenerator = deps.idGenerator ?? randomUUID;
    this.clock = deps.clock ?? (() => new Date());
    this.maxPerSession = deps.maxPerSession ?? EVIDENCE_MAX_PER_SESSION;
  }

  async execute(command: AddSessionEvidenceLinkCommand): Promise<SessionEvidenceDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'sesion.editar',
      scope: 'GLOBAL',
    });

    return await this.deps.unitOfWork.run(async () => {
      const session = await this.deps.sessionRepository.findByIdForUpdate(command.sessionId);
      if (!session) {
        throw new SessionNotFoundError(command.sessionId);
      }
      await assertSessionEditableForEvidence(session, this.deps.processExecutionReader);
      if ((await this.deps.evidenceRepository.countBySession(session.id)) >= this.maxPerSession) {
        throw new SessionEvidenceLimitReachedError(this.maxPerSession);
      }

      const evidence = SessionEvidence.createLink({
        id: this.idGenerator(),
        sessionId: session.id,
        url: command.url,
        description: command.description,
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

      return buildSessionEvidenceDto(evidence, { frozen: false });
    });
  }
}
