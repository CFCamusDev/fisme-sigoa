import { describe, expect, it } from 'vitest';
import { InProcessBackupJobScheduler } from './in-process-backup-job-scheduler.js';

describe('InProcessBackupJobScheduler', () => {
  it('runs the job after scheduling and drain waits for it', async () => {
    const scheduler = new InProcessBackupJobScheduler();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let finished = false;

    scheduler.schedule(async () => {
      await gate;
      finished = true;
    });
    expect(scheduler.pending).toBe(1);
    expect(finished).toBe(false);

    release();
    await scheduler.drain();

    expect(finished).toBe(true);
    expect(scheduler.pending).toBe(0);
  });

  it('swallows a failing job so no rejection is left unhandled', async () => {
    const scheduler = new InProcessBackupJobScheduler();

    scheduler.schedule(() => Promise.reject(new Error('boom')));
    await expect(scheduler.drain()).resolves.toBeUndefined();
    expect(scheduler.pending).toBe(0);
  });
});
