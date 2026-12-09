import type { ListImprovementActionsParams } from '../api/list-improvement-actions';

export const improvementKeys = {
  all: ['improvement-actions'] as const,
  list: (params: ListImprovementActionsParams = {}) =>
    ['improvement-actions', 'list', params] as const,
};
