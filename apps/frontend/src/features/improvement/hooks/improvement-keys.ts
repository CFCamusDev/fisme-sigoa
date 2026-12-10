import type { ListImprovementActionsParams } from '../api/list-improvement-actions';
import type { ListImprovementPlansParams } from '../api/improvement-plans';

export const improvementKeys = {
  all: ['improvement-actions'] as const,
  list: (params: ListImprovementActionsParams = {}) =>
    ['improvement-actions', 'list', params] as const,
  detail: (actionId: string) => ['improvement-actions', 'detail', actionId] as const,
};

export const improvementPlanKeys = {
  all: ['improvement-plans'] as const,
  list: (params: ListImprovementPlansParams = {}) => ['improvement-plans', 'list', params] as const,
  detail: (planId: string) => ['improvement-plans', 'detail', planId] as const,
  registeredResolutions: ['improvement-plans', 'registered-resolutions'] as const,
};
