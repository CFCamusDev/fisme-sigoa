import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { MinutesCatalogReader } from '../../domain/ports/minutes-catalog-reader.js';
import type { MinutesCatalogTarget } from '../../domain/policies/minutes-edit.js';

/** Lectura de solo lectura del catálogo vigente (OE y AG) para los aportes del acta (RF-043). */
export class PrismaMinutesCatalogReader implements MinutesCatalogReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async listTargets(programId: string): Promise<readonly MinutesCatalogTarget[]> {
    const version = await this.dbProvider.get().catalogVersion.findFirst({
      where: { programId, status: 'APPROVED' },
      select: {
        objectives: { select: { code: true, statement: true }, orderBy: { order: 'asc' } },
        attributes: { select: { code: true, name: true }, orderBy: { order: 'asc' } },
      },
    });
    if (!version) {
      return [];
    }
    return [
      ...version.objectives.map((o) => ({ kind: 'OE' as const, code: o.code, title: o.statement })),
      ...version.attributes.map((a) => ({ kind: 'AG' as const, code: a.code, title: a.name })),
    ];
  }
}
