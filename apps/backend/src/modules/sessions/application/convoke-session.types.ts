import type { ConvocationKind } from '../domain/entities/convocation-kind.js';

export interface ConvokeSessionCommand {
  readonly actorId: string;
  readonly ip?: string | null;
  readonly sessionId: string;
  readonly kind: ConvocationKind;
  readonly message?: string | null;
}
