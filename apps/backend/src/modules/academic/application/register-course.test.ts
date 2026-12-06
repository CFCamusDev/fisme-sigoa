import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { StudyPlan } from '../domain/entities/study-plan.js';
import { CourseCodeAlreadyExistsError, StudyPlanNotFoundError } from '../domain/errors/index.js';
import type {
  CourseRepository,
  StudyPlanPermissionChecker,
  StudyPlanRepository,
} from '../domain/ports/index.js';
import { RegisterCourseUseCase } from './register-course.js';

describe('RegisterCourseUseCase', () => {
  let studyPlanRepository: MockProxy<StudyPlanRepository>;
  let courseRepository: MockProxy<CourseRepository>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: MockProxy<AuditLogger>;
  let useCase: RegisterCourseUseCase;

  const FIXED_NOW = new Date('2026-05-10T10:00:00.000Z');
  const STUDY_PLAN: StudyPlan = {
    id: 'sp-1',
    programId: 'prog-1',
    curriculumNumber: 4,
    version: 1,
    status: 'CURRENT',
    createdBy: 'actor-0',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  beforeEach(() => {
    studyPlanRepository = mock<StudyPlanRepository>();
    courseRepository = mock<CourseRepository>();
    permissionChecker = mock<StudyPlanPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = mock<AuditLogger>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    unitOfWork.run.mockImplementation(async (work) => work());
    studyPlanRepository.findByIdForUpdate.mockResolvedValue(STUDY_PLAN);
    courseRepository.listByPlan.mockResolvedValue([]);
    auditLogger.log.mockResolvedValue(undefined);

    courseRepository.create.mockImplementation(async (input) => ({
      id: input.id ?? 'course-new',
      studyPlanId: input.studyPlanId,
      cycle: input.cycle,
      code: input.code,
      name: input.name,
      credits: input.credits,
      createdBy: input.actorId,
      createdAt: input.now,
      updatedAt: input.now,
    }));

    useCase = new RegisterCourseUseCase({
      studyPlanRepository,
      courseRepository,
      permissionChecker,
      unitOfWork,
      auditLogger,
      clock: () => FIXED_NOW,
    });
  });

  it('registers the course and audits it', async () => {
    const result = await useCase.execute({
      studyPlanId: 'sp-1',
      cycle: 1,
      code: 'SI-101',
      name: 'Algoritmos y Estructura de Datos',
      credits: 4,
      actorId: 'actor-1',
      ip: '127.0.0.1',
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'academico.editar',
      scope: 'GLOBAL',
    });
    expect(studyPlanRepository.findByIdForUpdate).toHaveBeenCalledWith('sp-1');
    expect(courseRepository.create).toHaveBeenCalledWith({
      studyPlanId: 'sp-1',
      cycle: 1,
      code: 'SI-101',
      name: 'Algoritmos y Estructura de Datos',
      credits: 4,
      actorId: 'actor-1',
      now: FIXED_NOW,
    });
    expect(auditLogger.log).toHaveBeenCalledTimes(1);
    expect(auditLogger.log).toHaveBeenCalledWith({
      action: 'CREATE',
      entity: 'Course',
      entityId: 'course-new',
      actor: 'actor-1',
      ip: '127.0.0.1',
      before: null,
      after: {
        id: 'course-new',
        studyPlanId: 'sp-1',
        cycle: 1,
        code: 'SI-101',
        name: 'Algoritmos y Estructura de Datos',
        credits: 4,
      },
    });
    expect(result).toEqual({
      id: 'course-new',
      cycle: 1,
      code: 'SI-101',
      name: 'Algoritmos y Estructura de Datos',
      credits: 4,
      createdAt: FIXED_NOW.toISOString(),
    });
  });

  it('normalizes the code', async () => {
    const result = await useCase.execute({
      studyPlanId: 'sp-1',
      cycle: 2,
      code: '  si-201  ',
      name: '  Base de Datos  ',
      credits: 4,
      actorId: 'actor-1',
    });

    expect(courseRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'SI-201',
        name: 'Base de Datos',
      }),
    );
    expect(result.code).toBe('SI-201');
  });

  it('rejects a repeated code', async () => {
    courseRepository.listByPlan.mockResolvedValue([
      {
        id: 'course-1',
        studyPlanId: 'sp-1',
        cycle: 1,
        code: 'SI-101',
        name: 'Existente',
        credits: 4,
        createdBy: 'actor-0',
        createdAt: FIXED_NOW,
        updatedAt: FIXED_NOW,
      },
    ]);

    await expect(
      useCase.execute({
        studyPlanId: 'sp-1',
        cycle: 1,
        code: 'si-101',
        name: 'Duplicado',
        credits: 4,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(CourseCodeAlreadyExistsError);

    expect(courseRepository.create).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('throws forbidden without academico.editar', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({
        studyPlanId: 'sp-1',
        cycle: 1,
        code: 'SI-101',
        name: 'Algoritmos',
        credits: 4,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(unitOfWork.run).not.toHaveBeenCalled();
  });

  it('fails when the plan does not exist', async () => {
    studyPlanRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      useCase.execute({
        studyPlanId: 'missing-plan',
        cycle: 1,
        code: 'SI-101',
        name: 'Algoritmos',
        credits: 4,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(StudyPlanNotFoundError);

    expect(courseRepository.create).not.toHaveBeenCalled();
  });

  it('parses the response before committing', async () => {
    let settledInsideUow = false;
    courseRepository.create.mockResolvedValue({
      id: '',
      studyPlanId: 'sp-1',
      cycle: 1,
      code: 'SI-101',
      name: 'Algoritmos',
      credits: 4,
      createdBy: 'actor-1',
      createdAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
    });
    unitOfWork.run.mockImplementation(async (work) => {
      const dto = await work();
      settledInsideUow = true;
      return dto;
    });

    await expect(
      useCase.execute({
        studyPlanId: 'sp-1',
        cycle: 1,
        code: 'SI-101',
        name: 'Algoritmos',
        credits: 4,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow();

    expect(settledInsideUow).toBe(false);
  });

  it('rolls back when the audit fails', async () => {
    let settledInsideUow = false;
    auditLogger.log.mockRejectedValue(new Error('audit failure'));
    unitOfWork.run.mockImplementation(async (work) => {
      const dto = await work();
      settledInsideUow = true;
      return dto;
    });

    await expect(
      useCase.execute({
        studyPlanId: 'sp-1',
        cycle: 1,
        code: 'SI-101',
        name: 'Algoritmos',
        credits: 4,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow('audit failure');

    expect(settledInsideUow).toBe(false);
  });
});
