import { listInstrumentsResponseSchema } from '@sigoa/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import { InvalidInstrumentCriteriaError } from '../domain/errors/instrument-errors.js';
import type { InstrumentCourseReader } from '../domain/ports/instrument-course-reader.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import { ListInstrumentsUseCase } from './list-instruments.js';

describe('ListInstrumentsUseCase (HU-055, INC-5)', () => {
  let instrumentRepository: MockProxy<InstrumentRepository>;
  let courseReader: MockProxy<InstrumentCourseReader>;
  let permissionChecker: MockProxy<InstrumentPermissionChecker>;
  let useCase: ListInstrumentsUseCase;

  const NOW = new Date('2026-12-07T12:00:00Z');

  beforeEach(() => {
    instrumentRepository = mock<InstrumentRepository>();
    courseReader = mock<InstrumentCourseReader>();
    permissionChecker = mock<InstrumentPermissionChecker>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    permissionChecker.assertAllowedOnResource.mockResolvedValue(undefined);

    useCase = new ListInstrumentsUseCase({
      instrumentRepository,
      courseReader,
      permissionChecker,
    });
  });

  it('lists the instruments of an own course with the course name', async () => {
    courseReader.findCourseOffering.mockResolvedValue({
      id: 'offering-1',
      courseId: 'course-1',
      courseName: 'Tesis II',
      semesterId: 'sem-1',
      semesterCode: '2026-II',
      teacherId: 'teacher-1',
    });
    instrumentRepository.listByCourseOffering.mockResolvedValue({
      items: [
        {
          id: 'inst-1',
          type: 'RUBRIC',
          title: 'Rúbrica de Tesis II',
          version: 1,
          status: 'DRAFT',
          maxScore: 20,
          exampleCode: null,
          criteriaCount: 5,
          updatedAt: NOW,
        },
      ],
      total: 1,
    });

    const result = await useCase.execute({
      actorId: 'teacher-1',
      courseOfferingId: 'offering-1',
      page: 1,
      pageSize: 20,
    });

    expect(() => listInstrumentsResponseSchema.parse(result)).not.toThrow();
    expect(result.courseOffering).toEqual({
      id: 'offering-1',
      courseName: 'Tesis II',
      semesterCode: '2026-II',
    });
    expect(result.items).toHaveLength(1);
    expect(result.total).toBe(1);
  });

  it('lists the four examples', async () => {
    instrumentRepository.listExamples.mockResolvedValue({
      items: [
        {
          id: 'ex-1',
          type: 'RUBRIC',
          title: 'Rúbrica de evaluación de Tesis II',
          version: 1,
          status: 'APPROVED',
          maxScore: 20,
          exampleCode: 'INS-RUBRIC-TESIS2',
          criteriaCount: 5,
          updatedAt: NOW,
        },
        {
          id: 'ex-2',
          type: 'OBSERVATION_GUIDE',
          title: 'Guía de observación',
          version: 1,
          status: 'APPROVED',
          maxScore: 0,
          exampleCode: 'INS-OBS-TESIS2',
          criteriaCount: 10,
          updatedAt: NOW,
        },
        {
          id: 'ex-3',
          type: 'CHECKLIST',
          title: 'Lista de cotejo',
          version: 1,
          status: 'APPROVED',
          maxScore: 20,
          exampleCode: 'INS-CHECK-TESIS2',
          criteriaCount: 10,
          updatedAt: NOW,
        },
        {
          id: 'ex-4',
          type: 'RUBRIC',
          title: 'Rúbrica GPTI',
          version: 1,
          status: 'APPROVED',
          maxScore: 20,
          exampleCode: 'INS-RUBRIC-GPTI',
          criteriaCount: 4,
          updatedAt: NOW,
        },
      ],
      total: 4,
    });

    const result = await useCase.execute({
      actorId: 'teacher-1',
      examples: true,
      page: 1,
      pageSize: 20,
    });

    expect(result.courseOffering).toBeNull();
    expect(result.items).toHaveLength(4);
    expect(result.total).toBe(4);
  });

  it("denies another teacher's course", async () => {
    permissionChecker.assertAllowedOnResource.mockRejectedValue(
      new ForbiddenError('No tienes acceso al curso.'),
    );

    await expect(
      useCase.execute({
        actorId: 'other-teacher',
        courseOfferingId: 'offering-1',
        page: 1,
        pageSize: 20,
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(instrumentRepository.listByCourseOffering).not.toHaveBeenCalled();
  });

  it('rejects a query with both or neither filter', async () => {
    await expect(
      useCase.execute({
        actorId: 'teacher-1',
        courseOfferingId: 'offering-1',
        examples: true,
        page: 1,
        pageSize: 20,
      }),
    ).rejects.toThrow(InvalidInstrumentCriteriaError);

    await expect(
      useCase.execute({
        actorId: 'teacher-1',
        page: 1,
        pageSize: 20,
      }),
    ).rejects.toThrow(InvalidInstrumentCriteriaError);
  });
});
