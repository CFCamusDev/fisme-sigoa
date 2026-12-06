import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { StudyPlanProgramResolver } from '../../domain/ports/study-plan-program-resolver.js';

/** Resuelve el programa actual de la tabla `programs` sin importar el módulo `parameters`. */
export class PrismaStudyPlanProgramResolver implements StudyPlanProgramResolver {
  constructor(private readonly dbProvider: DbProvider) {}

  async getCurrentProgramId(): Promise<string | null> {
    const row = await this.dbProvider.get().program.findFirst({
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });

    return row?.id ?? null;
  }
}
