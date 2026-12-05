import type { MinutesSubmitBlockerValue } from '@sigoa/shared';
import type { Minutes } from '../domain/entities/minutes.js';
import { getMinutesSubmitBlockers } from '../domain/policies/submit-blockers.js';
import type { MinutesCommitteeReader } from '../domain/ports/index.js';

/** Calcula los motivos que bloquean «Enviar a revisión» de un acta (HU-092, RF-044, RS-034). */
export interface MinutesSubmitBlockersResolver {
  resolve(minutes: Minutes): Promise<readonly MinutesSubmitBlockerValue[]>;
}

/** Usa la misma regla del envío: Comité con miembros vigente en la fecha de la sesión. */
export class CommitteeMinutesSubmitBlockersResolver implements MinutesSubmitBlockersResolver {
  constructor(
    private readonly committeeReader: Pick<MinutesCommitteeReader, 'findInForceForSession'>,
  ) {}

  async resolve(minutes: Minutes): Promise<readonly MinutesSubmitBlockerValue[]> {
    if (minutes.status !== 'DRAFT') {
      return [];
    }
    const committee = await this.committeeReader.findInForceForSession(
      minutes.programId,
      minutes.sessionId,
    );
    return getMinutesSubmitBlockers({ status: minutes.status, committee });
  }
}
