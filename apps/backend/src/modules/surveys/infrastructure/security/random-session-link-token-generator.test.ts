import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { RandomSessionLinkTokenGenerator } from './random-session-link-token-generator.js';

describe('RandomSessionLinkTokenGenerator (HU-037)', () => {
  const generator = new RandomSessionLinkTokenGenerator();

  it('generates 32 random bytes and stores only the SHA-256 hash', () => {
    const generated = generator.generate();

    expect(Buffer.from(generated.token, 'base64url')).toHaveLength(32);
    expect(generated.tokenHash).toBe(createHash('sha256').update(generated.token).digest('hex'));
    expect(generated.tokenHash).not.toBe(generated.token);
    expect(generator.hash(generated.token)).toBe(generated.tokenHash);
  });

  it('never repeats', () => {
    const tokens = new Set(Array.from({ length: 50 }, () => generator.generate().token));
    expect(tokens.size).toBe(50);
  });
});
