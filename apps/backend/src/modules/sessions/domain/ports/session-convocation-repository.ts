import type { ConvocationKind } from '../entities/convocation-kind.js';
import type { ConvocationContent } from '../policies/convocation-content.js';
import type {
  ConvocationFailureReason,
  ConvocationRecipientStatus,
} from '../policies/convocation-recipient-status.js';

export interface ConvocationRecord {
  readonly id: string;
  readonly sessionId: string;
  readonly kind: ConvocationKind;
  readonly message: string | null;
  readonly snapshot: ConvocationContent;
  readonly withoutEmailCount: number;
  readonly createdBy: string;
  readonly createdAt: Date;
}

export interface ConvocationRecipientRecord {
  readonly id: string;
  readonly convocationId: string;
  readonly listMemberId: string;
  readonly email: string;
  readonly fullName: string;
  readonly status: ConvocationRecipientStatus;
  readonly failureReason: ConvocationFailureReason | null;
  readonly sentAt: Date | null;
  readonly attemptCount: number;
  readonly claimedAt: Date | null;
}

export interface NewConvocationRecipient {
  readonly listMemberId: string;
  readonly email: string;
  readonly fullName: string;
}

export interface CreateConvocationInput {
  readonly id?: string;
  readonly sessionId: string;
  readonly kind: ConvocationKind;
  readonly message: string | null;
  readonly snapshot: ConvocationContent;
  readonly withoutEmailCount: number;
  readonly createdBy: string;
  readonly now: Date;
  readonly recipients: readonly NewConvocationRecipient[];
}

export interface CreatedConvocation {
  readonly convocation: ConvocationRecord;
  readonly recipients: readonly ConvocationRecipientRecord[];
}

export interface ClaimRecipientsInput {
  readonly convocationId: string;
  readonly now: Date;
  readonly leaseMs: number;
}

export interface ActiveClaimInput {
  readonly convocationId: string;
  readonly now: Date;
  readonly leaseMs: number;
}

export interface ConvocationHistoryRecord {
  readonly convocation: ConvocationRecord;
  readonly sent: number;
  readonly failed: number;
  readonly pending: number;
}

export interface SessionConvocationRepository {
  /** Crea el lote con sus destinatarios ya reclamados por quien lo creó (envío en curso). */
  create(input: CreateConvocationInput): Promise<CreatedConvocation>;
  findLatestBySession(sessionId: string): Promise<ConvocationRecord | null>;
  /** Lotes más recientes primero, con los conteos por estado de sus destinatarios. */
  listHistory(sessionId: string, limit: number): Promise<readonly ConvocationHistoryRecord[]>;
  listRecipients(convocationId: string): Promise<readonly ConvocationRecipientRecord[]>;
  /**
   * Reclama de forma atómica los destinatarios Pendiente o Fallida sin envío en curso (arrendamiento vencido).
   * Devuelve solo las filas que ganó quien llama; una Fallida vuelve a Pendiente.
   */
  claimRecipients(input: ClaimRecipientsInput): Promise<readonly ConvocationRecipientRecord[]>;
  /** Actualización condicional Pendiente → Enviada. `false` si otra ejecución ya la resolvió. */
  markSent(recipientId: string, sentAt: Date): Promise<boolean>;
  /** Actualización condicional Pendiente → Fallida con un código de motivo. */
  markFailed(recipientId: string, reason: ConvocationFailureReason): Promise<boolean>;
  /** `true` si hay destinatarios Pendiente con un envío en curso dentro del arrendamiento. */
  hasActiveClaim(input: ActiveClaimInput): Promise<boolean>;
}
