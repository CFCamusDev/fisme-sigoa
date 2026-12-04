import type { ListSessionEvidencesResponse } from '@sigoa/shared';
import { SessionNotFoundError } from '../domain/errors/index.js';
import type {
  SessionEvidenceFreezeChecker,
  SessionEvidenceRepository,
  SessionPermissionChecker,
  SessionRepository,
} from '../domain/ports/index.js';
import type { ListSessionEvidencesQuery } from './list-session-evidences.types.js';
import { buildSessionEvidenceDto } from './session-evidence-dto.js';

export interface ListSessionEvidencesDependencies {
  readonly sessionRepository: Pick<SessionRepository, 'findById'>;
  readonly evidenceRepository: Pick<SessionEvidenceRepository, 'listBySession'>;
  readonly freezeChecker: Pick<SessionEvidenceFreezeChecker, 'findFrozenIds'>;
  readonly permissionChecker: SessionPermissionChecker;
}

/** Lista las evidencias de la sesión (HU-041, RF-041). Lectura: no audita. */
export class ListSessionEvidencesUseCase {
  constructor(private readonly deps: ListSessionEvidencesDependencies) {}

  async execute(query: ListSessionEvidencesQuery): Promise<ListSessionEvidencesResponse> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: query.actorId,
      permission: 'sesion.ver',
      scope: 'GLOBAL',
    });

    const session = await this.deps.sessionRepository.findById(query.sessionId);
    if (!session) {
      throw new SessionNotFoundError(query.sessionId);
    }

    const evidences = await this.deps.evidenceRepository.listBySession(session.id);
    const frozenIds = await this.deps.freezeChecker.findFrozenIds(
      evidences.map((evidence) => evidence.id),
    );
    return {
      items: evidences.map((evidence) =>
        buildSessionEvidenceDto(evidence, { frozen: frozenIds.has(evidence.id) }),
      ),
    };
  }
}
