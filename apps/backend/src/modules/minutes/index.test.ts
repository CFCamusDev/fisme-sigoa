import { describe, expect, it } from 'vitest';
import { createMinutesModule } from './index.js';

describe('createMinutesModule', () => {
  it('returns an empty router when no dependencies are provided', () => {
    const { minutes, minutesById } = createMinutesModule();

    expect(typeof minutes).toBe('function');
    expect(minutes.stack).toHaveLength(0);
    expect(typeof minutesById).toBe('function');
    expect(minutesById.stack).toHaveLength(0);
  });
});
