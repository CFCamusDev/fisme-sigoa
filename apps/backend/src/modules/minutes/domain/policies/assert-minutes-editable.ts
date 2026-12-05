import { MinutesExecutionClosedError } from '../errors/minutes-execution-closed-error.js';
import { MinutesNotEditableError } from '../errors/minutes-not-editable-error.js';
import type { Minutes } from '../entities/minutes.js';

/**
 * Precondiciones para editar el acta (RF-043, RS-003): solo en Borrador y con ningún proceso de la
 * sesión cerrado o anulado (mismo criterio que al generarla).
 */
export function assertMinutesEditable(
  minutes: Minutes,
  executionStatuses: readonly string[],
): void {
  if (minutes.status !== 'DRAFT') {
    throw new MinutesNotEditableError();
  }
  if (executionStatuses.some((status) => status === 'CLOSED' || status === 'VOIDED')) {
    throw new MinutesExecutionClosedError('editar');
  }
}
