import { createHash, randomBytes } from 'node:crypto';
import type {
  GeneratedSessionLinkToken,
  SessionLinkTokenGenerator,
} from '../../domain/ports/session-link-token-generator.js';

export const SESSION_LINK_TOKEN_BYTES = 32;

export class RandomSessionLinkTokenGenerator implements SessionLinkTokenGenerator {
  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  generate(): GeneratedSessionLinkToken {
    const token = randomBytes(SESSION_LINK_TOKEN_BYTES).toString('base64url');
    return { token, tokenHash: this.hash(token) };
  }
}
