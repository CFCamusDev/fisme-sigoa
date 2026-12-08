import { listInstrumentsResponseSchema } from '@sigoa/shared';
import {
  InstrumentCourseOfferingNotFoundError,
  InvalidInstrumentCriteriaError,
} from '../domain/errors/instrument-errors.js';
import type { InstrumentCourseReader } from '../domain/ports/instrument-course-reader.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type {
  InstrumentRepository,
  InstrumentSummaryRecord,
} from '../domain/ports/instrument-repository.js';
import type { ListInstrumentsQuery, ListInstrumentsResult } from './list-instruments.types.js';

export interface ListInstrumentsDependencies {
  readonly instrumentRepository: InstrumentRepository;
  readonly courseReader: InstrumentCourseReader;
  readonly permissionChecker: InstrumentPermissionChecker;
}

function mapSummary(item: InstrumentSummaryRecord) {
  return {
    id: item.id,
    type: item.type,
    title: item.title,
    version: item.version,
    status: item.status,
    maxScore: item.maxScore,
    exampleCode: item.exampleCode,
    criteriaCount: item.criteriaCount,
    updatedAt: item.updatedAt.toISOString(),
  };
}

/**
 * Lista los instrumentos de un curso del semestre o los ejemplos institucionales
 * con paginación acotada y control de permisos por recurso (HU-055, INC-5).
 */
export class ListInstrumentsUseCase {
  constructor(private readonly deps: ListInstrumentsDependencies) {}

  async execute(query: ListInstrumentsQuery): Promise<ListInstrumentsResult> {
    const hasCourse = query.courseOfferingId !== undefined;
    const hasExamples = query.examples === true;

    if (hasCourse === hasExamples) {
      throw new InvalidInstrumentCriteriaError(
        'Debes indicar exactamente uno de courseOfferingId o examples=true.',
      );
    }

    if (hasExamples) {
      await this.deps.permissionChecker.assertAllowed({
        actorId: query.actorId,
        permission: 'instrumento.ver',
        scope: 'OWN',
      });

      const result = await this.deps.instrumentRepository.listExamples({
        page: query.page,
        pageSize: query.pageSize,
      });

      return listInstrumentsResponseSchema.parse({
        courseOffering: null,
        items: result.items.map(mapSummary),
        total: result.total,
        page: query.page,
        pageSize: query.pageSize,
      });
    }

    const courseOfferingId = query.courseOfferingId!;
    await this.deps.permissionChecker.assertAllowedOnResource({
      actorId: query.actorId,
      permission: 'instrumento.ver',
      resource: { type: 'COURSE_OFFERING', id: courseOfferingId },
    });

    const offering = await this.deps.courseReader.findCourseOffering(courseOfferingId);
    if (!offering) {
      throw new InstrumentCourseOfferingNotFoundError(courseOfferingId);
    }

    const result = await this.deps.instrumentRepository.listByCourseOffering({
      courseOfferingId: offering.id,
      page: query.page,
      pageSize: query.pageSize,
    });

    return listInstrumentsResponseSchema.parse({
      courseOffering: {
        id: offering.id,
        courseName: offering.courseName,
        semesterCode: offering.semesterCode,
      },
      items: result.items.map(mapSummary),
      total: result.total,
      page: query.page,
      pageSize: query.pageSize,
    });
  }
}
