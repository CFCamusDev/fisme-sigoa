import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { SemesterReader, SemesterSummary } from '../../domain/ports/semester-reader.js';

/** Lee la existencia y código de un semestre sin importar el módulo `parameters`. */
export class PrismaSemesterReader implements SemesterReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findById(id: string): Promise<SemesterSummary | null> {
    const row = await this.dbProvider.get().semester.findUnique({
      where: { id },
      select: { id: true, code: true },
    });

    return row ?? null;
  }
}
