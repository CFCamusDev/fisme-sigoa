import { describe, expect, it } from 'vitest';
import { createMinutesModule } from './index.js';

describe('createMinutesModule', () => {
  it('returns an empty router until the use cases are wired', () => {
    const { minutes } = createMinutesModule();

    expect(typeof minutes).toBe('function');
    expect(minutes.stack).toHaveLength(0);
  });
});
