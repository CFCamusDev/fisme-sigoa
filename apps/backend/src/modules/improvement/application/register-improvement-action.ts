import { randomUUID } from 'node:crypto';
import { improvementActionSchema } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { ImprovementAction } from '../domain/entities/improvement-action.js';
import {
  ImprovementAttributeNotFoundError,
  ImprovementObjectiveNotFoundError,
  ImprovementResponsibleNotFoundError,
  ImprovementSourceNotFoundError,
} from '../domain/errors/improvement-errors.js';
import type { ImprovementActionRepository } from '../domain/ports/improvement-action-repository.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import type { ImprovementReferenceReader } from '../domain/ports/improvement-reference-reader.js';
import type { ImprovementSourceReader } from '../domain/ports/improvement-source-reader.js';
import { ImprovementActionCode } from '../domain/value-objects/improvement-action-code.js';
import { toImprovementActionDto } from './improvement-action-dto.js';
import type {
  RegisterImprovementActionCommand,
  RegisterImprovementActionResult,
} from './register-improvement-action.types.js';

export interface RegisterImprovementActionDependencies {
  readonly permissionChecker: ImprovementPermissionChecker;
  readonly sourceReader: ImprovementSourceReader;
  readonly referenceReader: ImprovementReferenceReader;
  readonly repository: ImprovementActionRepository;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly idGenerator?: () => string;
  readonly clock?: () => Date;
}

function utcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/**
 * Registra una acción de mejora (RF-064, RN-090, RN-091): valida origen, AG, OE y responsable del
 * mismo programa, asigna el código AM-EPIS-NN/AAAA y la persiste con su auditoría en una sola
 * transacción. El origen se referencia, nunca se modifica (RN-007).
 */
export class RegisterImprovementActionUseCase {
  private readonly idGenerator: () => string;

  private readonly clock: () => Date;

  constructor(private readonly deps: RegisterImprovementActionDependencies) {
    this.idGenerator = deps.idGenerator ?? randomUUID;
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(
    command: RegisterImprovementActionCommand,
  ): Promise<RegisterImprovementActionResult> {
    return this.deps.unitOfWork.run(async () => {
      await this.deps.permissionChecker.assertAllowed({
        actorId: command.actorId,
        permission: 'accion_mejora.editar',
        scope: 'GLOBAL',
        ...(command.meta ? { meta: command.meta } : {}),
      });

      const program = await this.deps.sourceReader.findProgram(command.source);
      if (!program) {
        throw new ImprovementSourceNotFoundError();
      }

      const attributeIds = [...new Set(command.attributeIds)];
      const foundAttributes = await this.deps.referenceReader.findAttributeIds(
        program.programId,
        attributeIds,
      );
      if (foundAttributes.length !== attributeIds.length) {
        throw new ImprovementAttributeNotFoundError();
      }

      const objectiveIds = [...new Set(command.objectiveIds)];
      const foundObjectives = await this.deps.referenceReader.findObjectiveIds(
        program.programId,
        objectiveIds,
      );
      if (foundObjectives.length !== objectiveIds.length) {
        throw new ImprovementObjectiveNotFoundError();
      }

      const now = this.clock();
      const responsibleInForce = await this.deps.referenceReader.isResponsibleInForce(
        program.programId,
        command.responsibleMemberId,
        utcDay(now),
      );
      if (!responsibleInForce) {
        throw new ImprovementResponsibleNotFoundError();
      }

      // El correlativo se asigna en la misma transacción que el alta: si algo falla, no se consume.
      const year = ImprovementActionCode.yearOf(now);
      const sequence = await this.deps.repository.allocateSequence(program.programId, year);
      const action = ImprovementAction.register({
        id: this.idGenerator(),
        programId: program.programId,
        code: ImprovementActionCode.of({ programCode: program.programCode, year, sequence }),
        source: command.source,
        name: command.name,
        description: command.description,
        // Con repetidos, la entidad rechaza la solicitud con su mensaje (no se deduplica en silencio).
        attributeIds: command.attributeIds,
        objectiveIds: command.objectiveIds,
        deadline: command.deadline,
        resources: command.resources,
        goals: command.goals,
        responsibleMemberId: command.responsibleMemberId,
        createdBy: command.actorId,
        now,
      });

      await this.deps.repository.create(action);
      // Se valida el DTO antes de confirmar: un fallo de serialización no puede ocurrir tras el commit.
      const dto = improvementActionSchema.parse(toImprovementActionDto(action.toProps()));

      await this.deps.auditLogger.log({
        action: 'CREATE',
        entity: 'ImprovementAction',
        entityId: dto.id,
        actor: command.actorId,
        ip: command.ip,
        before: null,
        after: dto,
      });

      return dto;
    });
  }
}
