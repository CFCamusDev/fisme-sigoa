import type { MinutesDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  MinutesCommitteeNotInForceError,
  MinutesExecutionClosedError,
  MinutesIdNotFoundError,
  MinutesNotDraftError,
  MinutesStaleError,
} from '../domain/errors/index.js';
import type {
  MinutesCommitteeReader,
  MinutesContributionRepository,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesSourceReader,
  MinutesTemplateReader,
} from '../domain/ports/index.js';
import { buildMinutesDto } from './minutes-dto.js';
import type { SubmitMinutesForReviewCommand } from './submit-minutes-for-review.types.js';

export interface SubmitMinutesForReviewDependencies {
  readonly minutesRepository: MinutesRepository;
  readonly contributionRepository: MinutesContributionRepository;
  readonly sourceReader: MinutesSourceReader;
  readonly templateReader: MinutesTemplateReader;
  readonly committeeReader: MinutesCommitteeReader;
  readonly permissionChecker: MinutesPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Envía un acta en Borrador a revisión (HU-044, RF-044, RS-020, RS-034). Congela los resultados del acta
 * y los firmantes del Comité de Calidad vigente en la fecha de la sesión dentro de una sola transacción;
 * si dos envíos parten del mismo estado/`updatedAt`, solo uno gana y el otro recibe 409.
 */
export class SubmitMinutesForReviewUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: SubmitMinutesForReviewDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: SubmitMinutesForReviewCommand): Promise<MinutesDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'acta.enviar_revision',
      scope: 'GLOBAL',
    });

    return await this.deps.unitOfWork.run(async () => {
      const minutes = await this.deps.minutesRepository.findById(command.minutesId);
      if (!minutes) {
        throw new MinutesIdNotFoundError(command.minutesId);
      }

      const source = await this.deps.sourceReader.read(minutes.sessionId);
      const hasClosedExecution = (source?.executions ?? []).some(
        (execution) => execution.status === 'CLOSED' || execution.status === 'VOIDED',
      );
      if (hasClosedExecution) {
        throw new MinutesExecutionClosedError('enviar a revisión');
      }

      if (minutes.status !== 'DRAFT') {
        throw new MinutesNotDraftError();
      }

      const sessionDate =
        source?.session.sessionDate ??
        new Date(`${minutes.content.general.sessionDate}T00:00:00.000Z`);
      const committee = await this.deps.committeeReader.findInForce(minutes.programId, sessionDate);
      if (!committee || committee.members.length === 0) {
        throw new MinutesCommitteeNotInForceError();
      }

      const updated = minutes.submitForReview(
        { committeeId: committee.committeeId, signers: committee.members },
        this.clock(),
      );

      const saved = await this.deps.minutesRepository.transition(updated, {
        expectedStatus: 'DRAFT',
        expectedUpdatedAt: command.expectedUpdatedAt,
        updatedBy: command.actorId,
      });
      if (!saved) {
        throw new MinutesStaleError();
      }

      const [contributions, template] = await Promise.all([
        this.deps.contributionRepository.listByMinutesId(minutes.id),
        this.deps.templateReader.findVersionSummary(minutes.templateVersionId),
      ]);
      if (!template) {
        throw new MinutesIdNotFoundError(minutes.id);
      }

      const dto = buildMinutesDto(updated, contributions, template, []);

      await this.deps.auditLogger.log({
        action: 'STATE_CHANGE',
        entity: 'Minutes',
        entityId: minutes.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: {
          status: minutes.status,
          ...(minutes.returnComment !== null ? { returnComment: minutes.returnComment } : {}),
          signers: [],
        },
        after: {
          status: updated.status,
          signers: (updated.reviewSnapshot?.signers ?? []).map((signer) => ({
            fullName: signer.fullName,
            position: signer.position,
          })),
        },
      });

      return dto;
    });
  }
}
