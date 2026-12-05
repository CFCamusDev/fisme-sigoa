import type { MinutesCommitteeInForce } from '../ports/minutes-committee-reader.js';

export type MinutesSubmitBlocker = 'COMMITTEE_MISSING';

/** Hay Comité vigente utilizable cuando existe y tiene al menos un miembro que firme (RS-034). */
export function hasCommitteeInForce(committee: MinutesCommitteeInForce | null): boolean {
  return committee !== null && committee.members.length > 0;
}

/**
 * Motivos que impiden enviar un acta a revisión (HU-092, RF-044, RS-034). Solo un acta en Borrador se
 * puede enviar; la misma regla valida el envío y arma el aviso previo de la pantalla.
 */
export function getMinutesSubmitBlockers(input: {
  readonly status: string;
  readonly committee: MinutesCommitteeInForce | null;
}): readonly MinutesSubmitBlocker[] {
  if (input.status !== 'DRAFT') {
    return [];
  }
  return hasCommitteeInForce(input.committee) ? [] : ['COMMITTEE_MISSING'];
}
