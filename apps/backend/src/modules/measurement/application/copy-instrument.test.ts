import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CriterionLevel } from '../domain/entities/criterion-level.js';
import type { InstrumentCriterion } from '../domain/entities/instrument-criterion.js';
import type { Instrument } from '../domain/entities/instrument.js';
import {
  InstrumentCopySourceNotAllowedError,
  InstrumentCourseOfferingNotAssignedError,
} from '../domain/errors/instrument-errors.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { InstrumentCourseReader } from '../domain/ports/instrument-course-reader.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import { CopyInstrumentUseCase } from './copy-instrument.js';

describe('CopyInstrumentUseCase (HU-055, T-055-24)', () => {
  let instrumentRepository: MockProxy<InstrumentRepository>;
  let criterionRepository: MockProxy<InstrumentCriterionRepository>;
  let levelRepository: MockProxy<CriterionLevelRepository>;
  let courseReader: MockProxy<InstrumentCourseReader>;
  let permissionChecker: MockProxy<InstrumentPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: CopyInstrumentUseCase;

  const NOW = new Date('2026-12-07T12:00:00Z');

  const targetOffering = {
    id: 'offering-target',
    courseId: 'course-1',
    courseName: 'Tesis II',
    semesterId: 'sem-2',
    semesterCode: '2026-II',
    teacherId: 'teacher-1',
  };

  const previousOffering = {
    id: 'offering-prev',
    courseId: 'course-1',
    courseName: 'Tesis II',
    semesterId: 'sem-1',
    semesterCode: '2026-I',
    teacherId: 'teacher-1',
  };

  const exampleChecklist: Instrument = {
    id: 'example-check',
    courseOfferingId: null,
    exampleCode: 'INS-CHECK-TESIS2',
    isExample: true,
    type: 'CHECKLIST',
    title: 'Lista de cotejo de informe final de Tesis II',
    version: 1,
    status: 'APPROVED',
    maxScore: 20,
    sourceInstrumentId: null,
    createdBy: null,
    updatedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
  };

  const sourceCriteria: InstrumentCriterion[] = [
    {
      id: 'src-crit-1',
      instrumentId: 'example-check',
      order: 1,
      description: 'Ítem 1',
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];

  const sourceLevels: CriterionLevel[] = [
    {
      id: 'src-lvl-1',
      criterionId: 'src-crit-1',
      order: 1,
      label: 'Sí',
      descriptor: '',
      score: 2,
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: 'src-lvl-2',
      criterionId: 'src-crit-1',
      order: 2,
      label: 'No',
      descriptor: '',
      score: 0,
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];

  beforeEach(() => {
    instrumentRepository = mock<InstrumentRepository>();
    criterionRepository = mock<InstrumentCriterionRepository>();
    levelRepository = mock<CriterionLevelRepository>();
    courseReader = mock<InstrumentCourseReader>();
    permissionChecker = mock<InstrumentPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = new InMemoryAuditLogger();

    permissionChecker.assertAllowedOnResource.mockResolvedValue(undefined);
    unitOfWork.run.mockImplementation(async (callback) => callback());

    courseReader.findCourseOffering.mockImplementation(async (id) => {
      if (id === targetOffering.id) return targetOffering;
      if (id === previousOffering.id) return previousOffering;
      return null;
    });

    instrumentRepository.findById.mockResolvedValue(exampleChecklist);
    criterionRepository.listByInstrument.mockResolvedValue(sourceCriteria);
    levelRepository.listByInstrument.mockResolvedValue(sourceLevels);

    instrumentRepository.create.mockImplementation(async (input) => ({
      id: 'copied-1',
      courseOfferingId: input.courseOfferingId,
      exampleCode: null,
      isExample: false,
      type: input.type,
      title: input.title,
      version: input.version,
      status: 'DRAFT',
      maxScore: input.maxScore ?? 0,
      sourceInstrumentId: input.sourceInstrumentId ?? null,
      createdBy: input.createdBy,
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
    }));

    criterionRepository.applyChanges.mockImplementation(async (input) =>
      input.upserts.map((u) => ({
        id: u.id,
        instrumentId: input.instrumentId,
        order: u.order,
        description: u.description,
        createdAt: NOW,
        updatedAt: NOW,
      })),
    );

    levelRepository.replaceForCriteria.mockImplementation(async (input) =>
      input.levels.map((l) => ({
        id: l.id,
        criterionId: l.criterionId,
        order: l.order,
        label: l.label,
        descriptor: l.descriptor,
        score: l.score,
        createdAt: NOW,
        updatedAt: NOW,
      })),
    );

    let seq = 0;
    useCase = new CopyInstrumentUseCase({
      instrumentRepository,
      criterionRepository,
      levelRepository,
      courseReader,
      permissionChecker,
      unitOfWork,
      auditLogger,
      generateId: () => {
        seq += 1;
        return `copy-id-${seq}`;
      },
    });
  });

  it('creates an editable draft copy of the example checklist', async () => {
    const result = await useCase.execute({
      actorId: 'teacher-1',
      sourceInstrumentId: exampleChecklist.id,
      courseOfferingId: targetOffering.id,
    });

    expect(result.instrument).toMatchObject({
      id: 'copied-1',
      courseOfferingId: targetOffering.id,
      exampleCode: null,
      type: 'CHECKLIST',
      title: exampleChecklist.title,
      version: 1,
      status: 'DRAFT',
      maxScore: 2,
      sourceInstrumentId: exampleChecklist.id,
    });
    expect(result.instrument.criteria).toHaveLength(1);
    expect(result.instrument.criteria[0]?.levels).toHaveLength(2);
  });

  it('records the source and audits the creation', async () => {
    await useCase.execute({
      actorId: 'teacher-1',
      sourceInstrumentId: exampleChecklist.id,
      courseOfferingId: targetOffering.id,
      title: 'Mi lista adaptada',
      ip: '127.0.0.1',
    });

    expect(auditLogger.events).toHaveLength(1);
    expect(auditLogger.events[0]).toMatchObject({
      action: 'CREATE',
      entity: 'Instrument',
      entityId: 'copied-1',
      before: null,
      after: {
        courseOfferingId: targetOffering.id,
        sourceInstrumentId: exampleChecklist.id,
        title: 'Mi lista adaptada',
        version: 1,
        status: 'DRAFT',
      },
    });
  });

  it('copies an own approved instrument as the next version', async () => {
    instrumentRepository.findById.mockResolvedValue({
      ...exampleChecklist,
      id: 'own-approved',
      courseOfferingId: previousOffering.id,
      exampleCode: null,
      isExample: false,
      version: 2,
      status: 'APPROVED',
      createdBy: 'teacher-1',
    });

    const result = await useCase.execute({
      actorId: 'teacher-1',
      sourceInstrumentId: 'own-approved',
      courseOfferingId: targetOffering.id,
    });

    expect(permissionChecker.assertAllowedOnResource).toHaveBeenCalledWith({
      actorId: 'teacher-1',
      permission: 'instrumento.ver',
      resource: { type: 'COURSE_OFFERING', id: previousOffering.id },
    });
    expect(result.instrument.version).toBe(3);
    expect(result.instrument.sourceInstrumentId).toBe('own-approved');
  });

  it("rejects another teacher's instrument", async () => {
    instrumentRepository.findById.mockResolvedValue({
      ...exampleChecklist,
      id: 'other-teacher-inst',
      courseOfferingId: previousOffering.id,
      exampleCode: null,
      isExample: false,
      status: 'APPROVED',
      createdBy: 'other-teacher',
    });

    permissionChecker.assertAllowedOnResource
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new ForbiddenError('No tienes acceso al curso de origen.'));

    await expect(
      useCase.execute({
        actorId: 'teacher-1',
        sourceInstrumentId: 'other-teacher-inst',
        courseOfferingId: targetOffering.id,
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(instrumentRepository.create).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('rejects a draft source', async () => {
    instrumentRepository.findById.mockResolvedValue({
      ...exampleChecklist,
      id: 'draft-src',
      courseOfferingId: previousOffering.id,
      exampleCode: null,
      isExample: false,
      status: 'DRAFT',
      createdBy: 'teacher-1',
    });

    await expect(
      useCase.execute({
        actorId: 'teacher-1',
        sourceInstrumentId: 'draft-src',
        courseOfferingId: targetOffering.id,
      }),
    ).rejects.toThrow(InstrumentCopySourceNotAllowedError);

    expect(instrumentRepository.create).not.toHaveBeenCalled();
  });

  it('rejects a source of another course', async () => {
    instrumentRepository.findById.mockResolvedValue({
      ...exampleChecklist,
      id: 'other-course-src',
      courseOfferingId: 'offering-other-course',
      exampleCode: null,
      isExample: false,
      status: 'APPROVED',
      createdBy: 'teacher-1',
    });
    courseReader.findCourseOffering.mockImplementation(async (id) => {
      if (id === targetOffering.id) return targetOffering;
      return {
        ...previousOffering,
        id: 'offering-other-course',
        courseId: 'course-other',
      };
    });

    await expect(
      useCase.execute({
        actorId: 'teacher-1',
        sourceInstrumentId: 'other-course-src',
        courseOfferingId: targetOffering.id,
      }),
    ).rejects.toThrow(InstrumentCopySourceNotAllowedError);
  });

  it('rejects a course without a teacher', async () => {
    courseReader.findCourseOffering.mockResolvedValue({
      ...targetOffering,
      teacherId: null,
    });

    await expect(
      useCase.execute({
        actorId: 'president-1',
        sourceInstrumentId: exampleChecklist.id,
        courseOfferingId: targetOffering.id,
      }),
    ).rejects.toThrow(InstrumentCourseOfferingNotAssignedError);
  });

  it('denies without permission and writes nothing', async () => {
    permissionChecker.assertAllowedOnResource.mockRejectedValue(
      new ForbiddenError('Permiso denegado.'),
    );

    await expect(
      useCase.execute({
        actorId: 'viewer-1',
        sourceInstrumentId: exampleChecklist.id,
        courseOfferingId: targetOffering.id,
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(unitOfWork.run).not.toHaveBeenCalled();
    expect(instrumentRepository.create).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });
});
