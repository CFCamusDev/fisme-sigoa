import { createHash, randomBytes } from 'node:crypto';
import {
  INVITATION_TOKEN_BYTES,
  computeInvitationExpiry,
} from '../../domain/policies/invitation-token.js';
import type {
  GeneratedInvitationToken,
  InvitationTokenGenerator,
} from '../../domain/ports/invitation-token-generator.js';

export class RandomInvitationTokenGenerator implements InvitationTokenGenerator {
  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  generate(now: Date, ttlDays: number): GeneratedInvitationToken {
    const rawBytes = randomBytes(INVITATION_TOKEN_BYTES);
    const token = rawBytes.toString('base64url');
    const tokenHash = this.hash(token);
    const expiresAt = computeInvitationExpiry(now, ttlDays);

    return {
      token,
      tokenHash,
      expiresAt,
    };
  }
}
