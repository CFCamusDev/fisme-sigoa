import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  INVITATION_EXPIRY_SWEEP_INTERVAL_MS,
  InvitationExpiryScheduler,
} from './invitation-expiry-scheduler.js';

describe('InvitationExpiryScheduler (HU-036, T-036-09)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs on the interval with fake timers', async () => {
    vi.useFakeTimers();
    const runSweep = vi.fn().mockResolvedValue(2);
    const logger = { error: vi.fn() };

    const scheduler = new InvitationExpiryScheduler({ runSweep, logger });
    scheduler.start();

    expect(runSweep).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(INVITATION_EXPIRY_SWEEP_INTERVAL_MS);
    expect(runSweep).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(INVITATION_EXPIRY_SWEEP_INTERVAL_MS);
    expect(runSweep).toHaveBeenCalledTimes(2);

    scheduler.stop();
    await vi.advanceTimersByTimeAsync(INVITATION_EXPIRY_SWEEP_INTERVAL_MS);
    expect(runSweep).toHaveBeenCalledTimes(2);
  });

  it('skips overlapping runs', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const runSweep = vi.fn().mockImplementation(async () => {
      await gate;
      return 1;
    });
    const logger = { error: vi.fn() };
    const scheduler = new InvitationExpiryScheduler({ runSweep, logger });

    const first = scheduler.runOnce();
    const second = await scheduler.runOnce();

    expect(second).toBeNull();
    expect(runSweep).toHaveBeenCalledTimes(1);

    release();
    expect(await first).toBe(1);
  });

  it('logs and survives a failing run', async () => {
    const boom = new Error('db down');
    const runSweep = vi.fn().mockRejectedValueOnce(boom).mockResolvedValueOnce(3);
    const logger = { error: vi.fn() };
    const scheduler = new InvitationExpiryScheduler({ runSweep, logger });

    const failed = await scheduler.runOnce();
    expect(failed).toBeNull();
    expect(logger.error).toHaveBeenCalledWith(boom, 'Error al expirar invitaciones vencidas.');

    const recovered = await scheduler.runOnce();
    expect(recovered).toBe(3);
  });
});
