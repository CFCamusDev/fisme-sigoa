import type { ProcessExecutionStatusValue, ProcessTypeValue } from '@sigoa/shared';
import { Prisma } from '../../../../shared/prisma/generated/client.js';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  SurveyProcessExecutionReader,
  SurveyProcessExecutionSummary,
} from '../../domain/ports/survey-process-execution-reader.js';

interface RawExecutionRow {
  readonly id: string;
  readonly name: string;
  readonly type: ProcessTypeValue;
  readonly status: ProcessExecutionStatusValue;
  readonly catalogVersionId: string;
}

export class PrismaSurveyProcessExecutionReader implements SurveyProcessExecutionReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findByIds(ids: readonly string[]): Promise<readonly SurveyProcessExecutionSummary[]> {
    if (ids.length === 0) {
      return [];
    }

    const rows = await this.dbProvider.get().$queryRaw<RawExecutionRow[]>`
      SELECT "id", "name", "type", "status", "catalogVersionId"
      FROM "process_executions"
      WHERE "id" IN (${Prisma.join([...ids])})
      FOR SHARE
    `;

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      type: row.type,
      status: row.status,
      catalogVersionId: row.catalogVersionId,
    }));
  }
}
