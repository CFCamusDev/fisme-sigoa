import { randomUUID } from 'node:crypto';
import type { MinutesDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { Minutes } from '../domain/entities/minutes.js';
import { MinutesContribution } from '../domain/entities/minutes-contribution.js';
import {
  MinutesSessionNotFoundError,
  MinutesTemplateNotPublishedError,
} from '../domain/errors/index.js';
import { assertMinutesGenerable } from '../domain/policies/assert-minutes-generable.js';
import { assembleMinutes } from '../domain/policies/minutes-assembler.js';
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
import { processAgendaLabel } from './minutes-labels.js';
import type { GenerateMinutesCommand } from './generate-minutes.types.js';

export const MINUTES_TEMPLATE_CODE = 'ACTA';

export interface GenerateMinutesDependencies {
  readonly sourceReader: MinutesSourceReader;
  readonly catalogReader: MinutesCatalogReader;
  readonly templateReader: MinutesTemplateReader;
  readonly minutesRepository: MinutesRepository;
  readonly contributionRepository: MinutesContributionRepository;
  readonly permissionChecker: MinutesPermissionChecker;
  readonly submitBlockersResolver: MinutesSubmitBlockersResolver;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly idGenerator?: () => string;
  readonly clock?: () => Date;
}

/**
 * Genera el acta en Borrador de una sesión con encuestas cerradas (HU-042, RF-042, RS-026, RS-020).
 * La lectura, el correlativo, el acta, sus aportes y la auditoría van en una sola transacción; la
 * carrera entre dos generaciones la decide el índice único (el perdedor revierte, correlativo incluido).
 */
export class GenerateMinutesUseCase {
  private readonly idGenerator: () => string;
  private readonly clock: () => Date;

  constructor(private readonly deps: GenerateMinutesDependencies) {
    this.idGenerator = deps.idGenerator ?? randomUUID;
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: GenerateMinutesCommand): Promise<MinutesDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'acta.editar',
      scope: 'GLOBAL',
    });

    return await this.deps.unitOfWork.run(async () => {
      const source = await this.deps.sourceReader.read(command.sessionId);
      if (!source) {
        throw new MinutesSessionNotFoundError(command.sessionId);
      }
      assertMinutesGenerable(source);

      const template = await this.deps.templateReader.findPublishedByCode(MINUTES_TEMPLATE_CODE);
      if (!template) {
        throw new MinutesTemplateNotPublishedError();
      }

      const assembled = assembleMinutes({
        session: source.session,
        executions: source.executions.map((execution) => ({
          programId: execution.programId,
          label: processAgendaLabel(execution.processType, execution.name),
        })),
        attendees: source.attendees,
        surveys: source.surveys.map((survey) => ({
          surveyId: survey.surveyId,
          title: survey.title,
          status: survey.status,
          ...(survey.minParticipation !== undefined
            ? { minParticipation: survey.minParticipation }
            : {}),
          ...(survey.closeReason !== undefined ? { closeReason: survey.closeReason } : {}),
          totalRespondents: survey.result?.totalRespondents ?? 0,
          items: survey.result?.items ?? [],
          openAnswers: survey.result?.openAnswers ?? [],
        })),
      });

      const programCode = source.executions.find(
        (execution) => execution.programId === assembled.programId,
      )?.programCode;
      const year = MinutesNumber.yearOf(source.session.sessionDate);
      const sequence = await this.deps.minutesRepository.allocateSequence(
        assembled.programId,
        year,
      );
      const number = MinutesNumber.of({ programCode: programCode ?? '', year, sequence });

      const now = this.clock();
      const minutes = Minutes.createDraft({
        id: this.idGenerator(),
        sessionId: source.sessionId,
        programId: assembled.programId,
        number,
        templateVersionId: template.id,
        content: assembled.content,
        createdBy: command.actorId,
        createdAt: now,
      });
      await this.deps.minutesRepository.create(minutes);

      const contributions = assembled.contributions.map((contribution) =>
        MinutesContribution.create({
          id: this.idGenerator(),
          minutesId: minutes.id,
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
        entityId: minutes.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: null,
        after: {
          id: minutes.id,
          sessionId: minutes.sessionId,
          number: minutes.number,
          status: minutes.status,
          templateVersionId: minutes.templateVersionId,
          contributions: contributions.length,
        },
      });

      const targets = await this.deps.catalogReader.listTargets(minutes.programId);
      const submitBlockers = await this.deps.submitBlockersResolver.resolve(minutes);
      return buildMinutesDto(minutes, contributions, template, targets, submitBlockers);
    });
  }
}
