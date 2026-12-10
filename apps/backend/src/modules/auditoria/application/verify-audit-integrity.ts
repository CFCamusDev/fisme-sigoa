import { auditVerificationSchema, type AuditVerificationDto } from '@sigoa/shared';
import type { AuditChainVerification } from '../../../shared/audit/audit-chain-verifier.js';
import type { AuditAccessChecker } from '../domain/ports/audit-access-checker.js';

export interface AuditChainVerifierPort {
  verify(batchSize?: number): Promise<AuditChainVerification>;
}

export interface VerifyAuditIntegrityCommand {
  readonly actorId: string;
  readonly meta?: { method?: string; route?: string };
}

export type VerifyAuditIntegrityResult = AuditVerificationDto;

export interface VerifyAuditIntegrityDependencies {
  readonly accessChecker: AuditAccessChecker;
  readonly chainVerifier: AuditChainVerifierPort;
  readonly now?: () => Date;
}

/**
 * Verificación de integridad de la cadena de auditoría (RF-071, RS-042, RNF-015). Solo lectura:
 * verifica `auditoria.ver` (Global) y recorre la cadena; no escribe ni audita (D3 del plan).
 * Recorrer toda la cadena es costoso, así que las llamadas simultáneas comparten una sola
 * verificación en vuelo (D5): N peticiones, un recorrido, el mismo resultado.
 */
export class VerifyAuditIntegrityUseCase {
  private inFlight: Promise<VerifyAuditIntegrityResult> | null = null;

  constructor(private readonly deps: VerifyAuditIntegrityDependencies) {}

  async execute(command: VerifyAuditIntegrityCommand): Promise<VerifyAuditIntegrityResult> {
    await this.deps.accessChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'auditoria.ver',
      scope: 'GLOBAL',
      ...(command.meta ? { meta: command.meta } : {}),
    });

    if (this.inFlight) {
      return this.inFlight;
    }
    const running = this.run().finally(() => {
      if (this.inFlight === running) {
        this.inFlight = null;
      }
    });
    this.inFlight = running;
    return running;
  }

  private async run(): Promise<VerifyAuditIntegrityResult> {
    const verification = await this.deps.chainVerifier.verify();
    const verifiedAt = (this.deps.now ?? (() => new Date()))().toISOString();
    return auditVerificationSchema.parse({
      valid: verification.valid,
      checked: verification.checked,
      verifiedAt,
      firstInvalid: verification.valid
        ? null
        : {
            sequence: verification.firstInvalid.sequence.toString(),
            reason: verification.firstInvalid.reason,
          },
    });
  }
}
