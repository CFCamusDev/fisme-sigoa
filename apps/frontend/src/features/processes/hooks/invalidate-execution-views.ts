import type { QueryClient } from '@tanstack/react-query';
import { processExecutionKeys } from './process-execution-keys';

export function invalidateExecutionViews(
  queryClient: QueryClient,
  executionId: string,
): Promise<void[]> {
  return Promise.all([
    queryClient.invalidateQueries({
      queryKey: processExecutionKeys.nextTransition(executionId),
    }),
    queryClient.invalidateQueries({
      queryKey: processExecutionKeys.board(executionId),
    }),
    queryClient.invalidateQueries({
      queryKey: processExecutionKeys.lists(),
    }),
  ]);
}
