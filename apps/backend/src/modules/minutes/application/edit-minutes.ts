import { randomUUID } from 'node:crypto';
import type { MinutesDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { Minutes } from '../domain/entities/minutes.js';
import type { MinutesContribution } from '../domain/entities/minutes-contribution.js';
import { MinutesIdNotFoundError, MinutesStaleError } from '../domain/errors/index.js';
import { assertMinutesEditable } from '../domain/policies/assert-minutes-editable.js';
import { applyMinutesEdit } from '../domain/policies/minutes-edit.js';
import type {
  MinutesCatalogReader,
  MinutesContributionRepository,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesSourceReader,
  MinutesTemplateReader,
} from '../domain/ports/index.js';
import type { EditMinutesCommand } from './edit-minutes.types.js';
import { buildMinutesDto } from './minutes-dto.js';
import type { MinutesSubmitBlockersResolver } from './submit-blockers-resolver.js';

export interface EditMinutesDependencies {
  readonly minutesRepository: MinutesRepository;
  readonly contributionRepository: MinutesContributionRepository;
  readonly sourceReader: MinutesSourceReader;
  readonly templateReader: MinutesTemplateReader;
  readonly catalogReader: MinutesCatalogReader;
  readonly permissionChecker: MinutesPermissionChecker;
  readonly submitBlockersResolver: MinutesSubmitBlockersResolver;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly idGenerator?: () => string;
  readonly clock?: () => Date;
}

function snapshot(minutes: Minutes, contributions: readonly MinutesContribution[]) {
  return {
    agenda: minutes.content.agenda.map((point) => point.item),
    contributions: contributions.map((c) => ({
      id: c.id,
      kind: c.kind,
      code: c.code,
      text: c.text,
    })),
  };
}

/**
 * Edita la agenda y los aportes de un acta en Borrador (HU-043, RF-043, RS-020). Lectura, reglas,
 * actualización condicional por `updatedAt`, reemplazo de aportes y auditoría van en una sola
 * transacción: si dos ediciones parten del mismo `updatedAt`, solo una gana y la otra recibe 409.
 * Los resultados, asistentes e información general nunca se modifican (CA2).
 */
export class EditMinutesUseCase {
  private readonly idGenerator: () => string;
  private readonly clock: () => Date;

  constructor(private readonly deps: EditMinutesDependencies) {
    this.idGenerator = deps.idGenerator ?? randomUUID;
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: EditMinutesCommand): Promise<MinutesDto> {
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
      assertMinutesEditable(
        minutes,
        (source?.executions ?? []).map((execution) => execution.status),
      );

      const [existing, targets, template] = await Promise.all([
        this.deps.contributionRepository.listByMinutesId(minutes.id),
        this.deps.catalogReader.listTargets(minutes.programId),
        this.deps.templateReader.findVersionSummary(minutes.templateVersionId),
      ]);
      if (!template) {
        throw new MinutesIdNotFoundError(command.minutesId);
      }

      const applied = applyMinutesEdit({
        minutes,
        existing,
        edit: { agenda: command.agenda, contributions: command.contributions },
        targets,
        actorId: command.actorId,
        now: this.clock(),
        idGenerator: this.idGenerator,
      });

      const saved = await this.deps.minutesRepository.updateDraft(applied.minutes, {
        expectedUpdatedAt: command.expectedUpdatedAt,
        updatedBy: command.actorId,
      });
      if (!saved) {
        throw new MinutesStaleError();
      }
      await this.deps.contributionRepository.replaceAll(
        minutes.id,
        applied.contributions,
        command.actorId,
      );

      await this.deps.auditLogger.log({
        action: 'UPDATE',
        entity: 'Minutes',
        entityId: minutes.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: snapshot(minutes, existing),
        after: snapshot(applied.minutes, applied.contributions),
      });

      const submitBlockers = await this.deps.submitBlockersResolver.resolve(applied.minutes);
      return buildMinutesDto(
        applied.minutes,
        applied.contributions,
        template,
        targets,
        submitBlockers,
      );
    });
  }
}
