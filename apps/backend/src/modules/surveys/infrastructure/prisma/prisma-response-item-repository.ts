import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { ResponseItem } from '../../domain/entities/response-item.js';
import type {
  CreateResponseItemInput,
  ResponseItemRepository,
} from '../../domain/ports/response-item-repository.js';
import { mapPrismaResponseItemRowToDomain } from './prisma-response-item-mapper.js';

export class PrismaResponseItemRepository implements ResponseItemRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async createMany(items: readonly CreateResponseItemInput[]): Promise<void> {
    if (items.length === 0) {
      return;
    }

    await this.dbProvider.get().responseItem.createMany({
      data: items.map((item) => ({
        ...(item.id !== undefined ? { id: item.id } : {}),
        responseId: item.responseId,
        questionId: item.questionId,
        scaleLevelId: item.scaleLevelId ?? null,
        value: item.value ?? null,
        openText: item.openText ?? null,
      })),
    });
  }

  async listByResponse(responseId: string): Promise<readonly ResponseItem[]> {
    const rows = await this.dbProvider.get().responseItem.findMany({
      where: { responseId },
      orderBy: [
        { question: { section: { order: 'asc' } } },
        { question: { order: 'asc' } },
        { id: 'asc' },
      ],
    });
    return rows.map(mapPrismaResponseItemRowToDomain);
  }
}
