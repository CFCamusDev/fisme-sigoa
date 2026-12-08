import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  InstrumentCourseOfferingNotAssignedError,
  InstrumentCourseOfferingNotFoundError,
} from '../domain/errors/instrument-errors.js';
import type { InstrumentCourseReader } from '../domain/ports/instrument-course-reader.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import type { CreateInstrumentCommand, CreateInstrumentResult } from './create-instrument.types.js';
import { buildInstrumentDto } from './instrument-dto.js';

export interface CreateInstrumentDependencies {
  readonly instrumentRepository: InstrumentRepository;
  readonly courseReader: InstrumentCourseReader;
  readonly permissionChecker: InstrumentPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

/**
 * Crea un instrumento en estado Borrador (versión 1) para un curso asignado y audita en la misma transacción (RF-055, CA1, RS-002, RS-020).
 */
export class CreateInstrumentUseCase {
  constructor(private readonly deps: CreateInstrumentDependencies) {}

  async execute(command: CreateInstrumentCommand): Promise<CreateInstrumentResult> {
    await this.deps.permissionChecker.assertAllowedOnResource({
      actorId: command.actorId,
      permission: 'instrumento.editar',
      resource: { type: 'COURSE_OFFERING', id: command.courseOfferingId },
    });

    return this.deps.unitOfWork.run(async () => {
      const offering = await this.deps.courseReader.findCourseOffering(command.courseOfferingId);
      if (!offering) {
        throw new InstrumentCourseOfferingNotFoundError(command.courseOfferingId);
      }

      if (!offering.teacherId) {
        throw new InstrumentCourseOfferingNotAssignedError(command.courseOfferingId);
      }

      const instrument = await this.deps.instrumentRepository.create({
        courseOfferingId: offering.id,
        type: command.type,
        title: command.title.trim(),
        version: 1,
        maxScore: 0,
        createdBy: command.actorId,
      });

      await this.deps.auditLogger.log({
        action: 'CREATE',
        entity: 'Instrument',
        entityId: instrument.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: null,
        after: {
          courseOfferingId: instrument.courseOfferingId,
          type: instrument.type,
          title: instrument.title,
          version: instrument.version,
          status: instrument.status,
          maxScore: instrument.maxScore,
        },
      });

      return {
        instrument: buildInstrumentDto({
          instrument,
          criteria: [],
          levels: [],
        }),
      };
    });
  }
}
