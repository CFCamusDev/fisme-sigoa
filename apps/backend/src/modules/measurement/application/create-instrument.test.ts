import { instrumentDtoSchema } from '@sigoa/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { Instrument } from '../domain/entities/instrument.js';
import {
  InstrumentAlreadyExistsError,
  InstrumentCourseOfferingNotAssignedError,
  InstrumentCourseOfferingNotFoundError,
} from '../domain/errors/instrument-errors.js';
import type { InstrumentCourseReader } from '../domain/ports/instrument-course-reader.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import { CreateInstrumentUseCase } from './create-instrument.js';

describe('CreateInstrumentUseCase (HU-055, T-055-22)', () => {
  let instrumentRepository: MockProxy<InstrumentRepository>;
  let courseReader: MockProxy<InstrumentCourseReader>;
  let permissionChecker: MockProxy<InstrumentPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: CreateInstrumentUseCase;

  const NOW = new Date('2026-12-07T12:00:00Z');

  const assignedOffering = {
    id: 'offering-1',
    courseId: 'course-1',
    courseName: 'Tesis II',
    semesterId: 'sem-1',
    semesterCode: '2026-II',
    teacherId: 'teacher-1',
  };

  const createdInstrument: Instrument = {
    id: 'inst-1',
    courseOfferingId: 'offering-1',
    exampleCode: null,
    isExample: false,
    type: 'RUBRIC',
    title: 'Rúbrica de Tesis II',
    version: 1,
    status: 'DRAFT',
    maxScore: 0,
    sourceInstrumentId: null,
    createdBy: 'teacher-1',
    updatedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
  };

  beforeEach(() => {
    instrumentRepository = mock<InstrumentRepository>();
    courseReader = mock<InstrumentCourseReader>();
    permissionChecker = mock<InstrumentPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = new InMemoryAuditLogger();

    permissionChecker.assertAllowedOnResource.mockResolvedValue(undefined);
    unitOfWork.run.mockImplementation(async (callback) => callback());
    courseReader.findCourseOffering.mockResolvedValue(assignedOffering);
    instrumentRepository.create.mockResolvedValue(createdInstrument);

    useCase = new CreateInstrumentUseCase({
      instrumentRepository,
      courseReader,
      permissionChecker,
      unitOfWork,
      auditLogger,
    });
  });

  it('creates a draft in version 1 and audits it', async () => {
    const result = await useCase.execute({
      actorId: 'teacher-1',
      courseOfferingId: 'offering-1',
      type: 'RUBRIC',
      title: '  Rúbrica de Tesis II  ',
      ip: '127.0.0.1',
    });

    expect(instrumentRepository.create).toHaveBeenCalledWith({
      courseOfferingId: 'offering-1',
      type: 'RUBRIC',
      title: 'Rúbrica de Tesis II',
      version: 1,
      maxScore: 0,
      createdBy: 'teacher-1',
    });
    expect(result.instrument).toMatchObject({
      id: 'inst-1',
      courseOfferingId: 'offering-1',
      type: 'RUBRIC',
      title: 'Rúbrica de Tesis II',
      version: 1,
      status: 'DRAFT',
      maxScore: 0,
      criteria: [],
    });
    expect(auditLogger.entries).toHaveLength(1);
    expect(auditLogger.entries[0]).toMatchObject({
      action: 'CREATE',
      entity: 'Instrument',
      entityId: 'inst-1',
      actor: 'teacher-1',
      before: null,
      after: {
        courseOfferingId: 'offering-1',
        type: 'RUBRIC',
        title: 'Rúbrica de Tesis II',
        version: 1,
        status: 'DRAFT',
        maxScore: 0,
      },
    });
  });

  it('rejects a course without a teacher', async () => {
    courseReader.findCourseOffering.mockResolvedValue({
      ...assignedOffering,
      teacherId: null,
    });

    await expect(
      useCase.execute({
        actorId: 'president-1',
        courseOfferingId: 'offering-1',
        type: 'RUBRIC',
        title: 'Rúbrica sin docente',
      }),
    ).rejects.toThrow(InstrumentCourseOfferingNotAssignedError);

    expect(instrumentRepository.create).not.toHaveBeenCalled();
    expect(auditLogger.entries).toHaveLength(0);
  });

  it('rejects an unknown course', async () => {
    courseReader.findCourseOffering.mockResolvedValue(null);

    await expect(
      useCase.execute({
        actorId: 'president-1',
        courseOfferingId: 'unknown-offering',
        type: 'RUBRIC',
        title: 'Rúbrica',
      }),
    ).rejects.toThrow(InstrumentCourseOfferingNotFoundError);

    expect(instrumentRepository.create).not.toHaveBeenCalled();
    expect(auditLogger.entries).toHaveLength(0);
  });

  it('propagates the conflict of a repeated title', async () => {
    instrumentRepository.create.mockRejectedValue(
      new InstrumentAlreadyExistsError('Rúbrica de Tesis II', 1),
    );

    await expect(
      useCase.execute({
        actorId: 'teacher-1',
        courseOfferingId: 'offering-1',
        type: 'RUBRIC',
        title: 'Rúbrica de Tesis II',
      }),
    ).rejects.toThrow(InstrumentAlreadyExistsError);

    expect(auditLogger.entries).toHaveLength(0);
  });

  it('denies without instrumento.editar and writes nothing', async () => {
    permissionChecker.assertAllowedOnResource.mockRejectedValue(
      new ForbiddenError('Permiso denegado.'),
    );

    await expect(
      useCase.execute({
        actorId: 'viewer-1',
        courseOfferingId: 'offering-1',
        type: 'RUBRIC',
        title: 'Rúbrica',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(unitOfWork.run).not.toHaveBeenCalled();
    expect(instrumentRepository.create).not.toHaveBeenCalled();
    expect(auditLogger.entries).toHaveLength(0);
  });

  it("denies another teacher's course", async () => {
    permissionChecker.assertAllowedOnResource.mockRejectedValue(
      new ForbiddenError('No eres titular del curso.'),
    );

    await expect(
      useCase.execute({
        actorId: 'other-teacher',
        courseOfferingId: 'offering-1',
        type: 'RUBRIC',
        title: 'Rúbrica ajena',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(unitOfWork.run).not.toHaveBeenCalled();
    expect(auditLogger.entries).toHaveLength(0);
  });

  it('returns a dto that satisfies the shared schema', async () => {
    const result = await useCase.execute({
      actorId: 'teacher-1',
      courseOfferingId: 'offering-1',
      type: 'RUBRIC',
      title: 'Rúbrica de Tesis II',
    });

    expect(() => instrumentDtoSchema.parse(result.instrument)).not.toThrow();
  });
});
