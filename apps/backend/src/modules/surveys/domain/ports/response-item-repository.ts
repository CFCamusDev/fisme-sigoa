import type { ResponseItem } from '../entities/response-item.js';

export interface CreateResponseItemInput {
  readonly id?: string;
  readonly responseId: string;
  readonly questionId: string;
  readonly scaleLevelId?: string | null;
  readonly value?: number | null;
  readonly openText?: string | null;
}

export interface ResponseItemRepository {
  createMany(items: readonly CreateResponseItemInput[]): Promise<void>;
  listByResponse(responseId: string): Promise<readonly ResponseItem[]>;
}
