import type { GetProcessExecutionsParams } from '../api/get-process-executions';

export const processExecutionKeys = {
  all: ['process-executions'] as const,
  lists: () => [...processExecutionKeys.all, 'list'] as const,
  list: (params: GetProcessExecutionsParams) =>
    [...processExecutionKeys.all, 'list', params] as const,
  nextTransition: (executionId: string) =>
    [...processExecutionKeys.all, 'next-transition', executionId] as const,
  board: (executionId: string) => [...processExecutionKeys.all, 'board', executionId] as const,
};
