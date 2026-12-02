import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { RandomInvitationTokenGenerator } from './random-invitation-token-generator.js';

describe('RandomInvitationTokenGenerator (HU-036, T-036-18)', () => {
  const generator = new RandomInvitationTokenGenerator();

  it('generates 32 random bytes', () => {
    const now = new Date('2026-12-01T10:00:00.000Z');
    const generated = generator.generate(now, 7);

    expect(Buffer.from(generated.token, 'base64url')).toHaveLength(32);
    expect(generated.expiresAt.toISOString()).toBe('2026-12-08T10:00:00.000Z');
  });

  it('stores only the SHA-256 hash', () => {
    const now = new Date('2026-12-01T10:00:00.000Z');
    const generated = generator.generate(now, 7);
    const expectedHash = createHash('sha256').update(generated.token).digest('hex');

    expect(generated.tokenHash).toBe(expectedHash);
    expect(generated.tokenHash).not.toBe(generated.token);
    expect(generated.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(generator.hash(generated.token)).toBe(generated.tokenHash);
  });

  it('never repeats', () => {
    const now = new Date('2026-12-01T10:00:00.000Z');
    const tokens = new Set<string>();
    const hashes = new Set<string>();

    for (let i = 0; i < 100; i += 1) {
      const generated = generator.generate(now, 7);
      tokens.add(generated.token);
      hashes.add(generated.tokenHash);
    }

    expect(tokens.size).toBe(100);
    expect(hashes.size).toBe(100);
  });
});
