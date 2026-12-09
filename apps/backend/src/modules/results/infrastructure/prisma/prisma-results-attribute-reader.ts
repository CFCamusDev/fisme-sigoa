import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  ResultsAttribute,
  ResultsAttributeReader,
} from '../../domain/ports/results-attribute-reader.js';

export class PrismaResultsAttributeReader implements ResultsAttributeReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findById(attributeId: string): Promise<ResultsAttribute | null> {
    return this.dbProvider.get().graduateAttribute.findUnique({
      where: { id: attributeId },
      select: { id: true, code: true, name: true },
    });
  }
}
