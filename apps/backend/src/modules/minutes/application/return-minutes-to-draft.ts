import type { MinutesDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  MinutesExecutionClosedError,
  MinutesIdNotFoundError,
  MinutesStaleError,
} from '../domain/errors/index.js';
import type {
  MinutesContributionRepository,
  MinutesEvidenceRepository,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesSourceReader,
  MinutesTemplateReader,
} from '../domain/ports/index.js';
import { buildMinutesDto } from './minutes-dto.js';
import type { MinutesSubmitBlockersResolver } from './submit-blockers-resolver.js';
import type { ReturnMinutesToDraftCommand } from './return-minutes-to-draft.types.js';

export interface ReturnMinutesToDraftDependencies {
  readonly minutesRepository: MinutesRepository;
  readonly contributionRepository: MinutesContributionRepository;
  readonly minutesEvidenceRepository: Pick<MinutesEvidenceRepository, 'deleteByMinutesId'>;
  readonly sourceReader: MinutesSourceReader;
  readonly templateReader: MinutesTemplateReader;
  readonly permissionChecker: MinutesPermissionChecker;
  readonly submitBlockersResolver: MinutesSubmitBlockersResolver;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Devuelve un acta En revisión a Borrador con un comentario obligatorio (HU-044, RF-044, RS-020).
 * Descarta el snapshot vigente (la auditoría conserva el anterior) y exige actualización condicional
 * por estado y `updatedAt` dentro de la misma transacción.
 */
export class ReturnMinutesToDraftUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: ReturnMinutesToDraftDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: ReturnMinutesToDraftCommand): Promise<MinutesDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'acta.editar',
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
        throw new MinutesExecutionClosedError('devolver');
      }

      const updated = minutes.returnToDraft(command.comment, this.clock());

      const saved = await this.deps.minutesRepository.transition(updated, {
        expectedStatus: 'IN_REVIEW',
        expectedUpdatedAt: command.expectedUpdatedAt,
        updatedBy: command.actorId,
      });
      if (!saved) {
        throw new MinutesStaleError();
      }
      await this.deps.minutesEvidenceRepository.deleteByMinutesId(minutes.id);

      const [contributions, template] = await Promise.all([
        this.deps.contributionRepository.listByMinutesId(minutes.id),
        this.deps.templateReader.findVersionSummary(minutes.templateVersionId),
      ]);
      if (!template) {
        throw new MinutesIdNotFoundError(minutes.id);
      }

      const submitBlockers = await this.deps.submitBlockersResolver.resolve(updated);
      const dto = buildMinutesDto(updated, contributions, template, [], submitBlockers);

      await this.deps.auditLogger.log({
        action: 'STATE_CHANGE',
        entity: 'Minutes',
        entityId: minutes.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: {
          status: minutes.status,
          signers: (minutes.reviewSnapshot?.signers ?? []).map((signer) => ({
            fullName: signer.fullName,
            position: signer.position,
          })),
        },
        after: {
          status: updated.status,
          returnComment: updated.returnComment,
          signers: [],
        },
      });

      return dto;
    });
  }
}
