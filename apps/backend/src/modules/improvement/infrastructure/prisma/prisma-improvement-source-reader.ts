import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { ImprovementActionSource } from '../../domain/entities/improvement-action.js';
import type {
  ImprovementSourceProgram,
  ImprovementSourceReader,
} from '../../domain/ports/improvement-source-reader.js';

export class PrismaImprovementSourceReader implements ImprovementSourceReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findProgram(source: ImprovementActionSource): Promise<ImprovementSourceProgram | null> {
    const client = this.dbProvider.get();
    if (source.type === 'ATTRIBUTE_RESULT') {
      // El programa del resultado es el del catálogo al que pertenece su AG.
      const row = await client.attributeResult.findUnique({
        where: { id: source.attributeResultId },
        select: {
          attribute: {
            select: { version: { select: { program: { select: { id: true, code: true } } } } },
          },
        },
      });
      const program = row?.attribute.version.program;
      return program ? { programId: program.id, programCode: program.code } : null;
    }
    const row = await client.minutes.findUnique({
      where: { id: source.minutesId },
      select: { program: { select: { id: true, code: true } } },
    });
    return row ? { programId: row.program.id, programCode: row.program.code } : null;
  }
}
