import { describe, expect, it } from 'vitest';
import { isRetryable, selectRetryable } from './convocation-recipient-status.js';

describe('convocation recipient status', () => {
  it('retries only failed and pending', () => {
    expect(isRetryable('FAILED')).toBe(true);
    expect(isRetryable('PENDING')).toBe(true);
    expect(isRetryable('SENT')).toBe(false);
  });

  it('never selects sent recipients for retry', () => {
    const selected = selectRetryable([
      { id: 'a', status: 'SENT' as const },
      { id: 'b', status: 'FAILED' as const },
      { id: 'c', status: 'PENDING' as const },
    ]);
    expect(selected.map((r) => r.id)).toEqual(['b', 'c']);
  });
});
