import { randomUUID } from 'node:crypto';
import type { MinutesDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { Minutes } from '../domain/entities/minutes.js';
import { MinutesContribution } from '../domain/entities/minutes-contribution.js';
import { MinutesExecutionClosedError, MinutesIdNotFoundError } from '../domain/errors/index.js';
import type {
  MinutesCatalogReader,
  MinutesContributionRepository,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesSourceReader,
  MinutesTemplateReader,
} from '../domain/ports/index.js';
import { MinutesNumber } from '../domain/value-objects/minutes-number.js';
import { buildMinutesDto } from './minutes-dto.js';
import type { MinutesSubmitBlockersResolver } from './submit-blockers-resolver.js';
import type { CorrectMinutesCommand } from './correct-minutes.types.js';

export interface CorrectMinutesDependencies {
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

/**
 * Crea el acta de corrección de un acta Firmada (HU-046, RF-046, RN-061, RS-003, RS-020). La original no
 * se modifica: pasa a Anulada cuando se firma la corrección (`SignMinutesUseCase`). El correlativo, el
 * acta, sus aportes y la auditoría van en una sola transacción; la carrera entre dos correcciones de la
 * misma acta la decide el índice único de corrección viva (el perdedor revierte, correlativo incluido).
 */
export class CorrectMinutesUseCase {
  private readonly idGenerator: () => string;
  private readonly clock: () => Date;

  constructor(private readonly deps: CorrectMinutesDependencies) {
    this.idGenerator = deps.idGenerator ?? randomUUID;
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: CorrectMinutesCommand): Promise<MinutesDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'acta.anular',
      scope: 'GLOBAL',
    });

    return await this.deps.unitOfWork.run(async () => {
      const original = await this.deps.minutesRepository.findById(command.minutesId);
      if (!original) {
        throw new MinutesIdNotFoundError(command.minutesId);
      }

      const source = await this.deps.sourceReader.read(original.sessionId);
      const hasClosedExecution = (source?.executions ?? []).some(
        (execution) => execution.status === 'CLOSED' || execution.status === 'VOIDED',
      );
      if (hasClosedExecution) {
        throw new MinutesExecutionClosedError('corregir');
      }

      const template = await this.deps.templateReader.findVersionSummary(
        original.templateVersionId,
      );
      if (!template) {
        throw new MinutesIdNotFoundError(original.id);
      }

      const now = this.clock();
      const sequence = await this.deps.minutesRepository.allocateSequence(
        original.programId,
        original.year,
      );
      const programCode = source?.executions.find(
        (execution) => execution.programId === original.programId,
      )?.programCode;
      const number = MinutesNumber.of({
        programCode: programCode ?? '',
        year: original.year,
        sequence,
      });

      const correction = Minutes.createCorrection(
        original,
        {
          id: this.idGenerator(),
          number,
          reason: command.reason,
          createdBy: command.actorId,
        },
        now,
      );
      await this.deps.minutesRepository.create(correction);

      const originalContributions = await this.deps.contributionRepository.listByMinutesId(
        original.id,
      );
      const contributions = originalContributions.map((contribution) =>
        MinutesContribution.create({
          id: this.idGenerator(),
          minutesId: correction.id,
          kind: contribution.kind,
          code: contribution.code,
          heading: contribution.heading,
          text: contribution.text,
          order: contribution.order,
          createdBy: command.actorId,
          createdAt: now,
        }),
      );
      await this.deps.contributionRepository.createMany(contributions);

      await this.deps.auditLogger.log({
        action: 'CREATE',
        entity: 'Minutes',
        entityId: correction.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: null,
        after: {
          id: correction.id,
          sessionId: correction.sessionId,
          number: correction.number,
          status: correction.status,
          correctedMinutesId: correction.correctedMinutesId,
          correctionReason: correction.correctionReason,
          contributions: contributions.length,
        },
      });

      const targets = await this.deps.catalogReader.listTargets(correction.programId);
      const submitBlockers = await this.deps.submitBlockersResolver.resolve(correction);
      return buildMinutesDto(correction, contributions, template, targets, submitBlockers);
    });
  }
}
