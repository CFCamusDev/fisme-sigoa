import { pendingInstrumentsResponseSchema } from '@sigoa/shared';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import type {
  ListPendingInstrumentsQuery,
  ListPendingInstrumentsResult,
} from './list-pending-instruments.types.js';

export interface ListPendingInstrumentsDependencies {
  readonly instrumentRepository: InstrumentRepository;
  readonly permissionChecker: InstrumentPermissionChecker;
}

/**
 * Lista los instrumentos en estado En aprobación ordenados del más antiguo al más reciente
 * para la bandeja de revisión del Presidente del Comité (RF-057, HU-057, INC-3).
 */
export class ListPendingInstrumentsUseCase {
  constructor(private readonly deps: ListPendingInstrumentsDependencies) {}

  async execute(query: ListPendingInstrumentsQuery): Promise<ListPendingInstrumentsResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: query.actorId,
      permission: 'instrumento.aprobar',
      scope: 'GLOBAL',
    });

    const page = await this.deps.instrumentRepository.listPendingApproval({
      page: query.page,
      pageSize: query.pageSize,
    });

    return pendingInstrumentsResponseSchema.parse({
      items: page.items.map((item) => ({
        id: item.id,
        courseOfferingId: item.courseOfferingId,
        courseName: item.courseName,
        semesterCode: item.semesterCode,
        type: item.type,
        title: item.title,
        version: item.version,
        status: item.status,
        maxScore: item.maxScore,
        criteriaCount: item.criteriaCount,
        updatedAt: item.updatedAt.toISOString(),
      })),
      total: page.total,
      page: query.page,
      pageSize: query.pageSize,
    });
  }
}
