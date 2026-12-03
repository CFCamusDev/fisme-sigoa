import type { Session } from '../domain/entities/session.js';
import { SessionExecutionNotFoundError } from '../domain/errors/index.js';
import { assertExecutionsLinkable } from '../domain/policies/session-execution-rule.js';
import type { SessionProcessExecutionReader } from '../domain/ports/session-process-execution-reader.js';

/**
 * La sesión solo admite cambios de evidencia mientras todos sus procesos sigan abiertos
 * (RS-003, RNF-017): un proceso Cerrado o Anulado congela su evidencia.
 */
export async function assertSessionEditableForEvidence(
  session: Session,
  processExecutionReader: SessionProcessExecutionReader,
): Promise<void> {
  const executions = await processExecutionReader.findByIds(session.executionIds);
  if (executions.length !== session.executionIds.length) {
    const found = new Set(executions.map((item) => item.id));
    throw new SessionExecutionNotFoundError(session.executionIds.filter((id) => !found.has(id)));
  }
  assertExecutionsLinkable(executions);
}
