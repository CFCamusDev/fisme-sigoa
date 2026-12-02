export const INVITATION_EXPIRY_SWEEP_INTERVAL_MS = 15 * 60 * 1000;

export interface InvitationExpiryLogger {
  error(error: unknown, message: string): void;
}

export interface InvitationExpirySchedulerDependencies {
  readonly runSweep: () => Promise<number>;
  readonly logger: InvitationExpiryLogger;
  readonly intervalMs?: number;
}

export class InvitationExpiryScheduler {
  private readonly intervalMs: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(private readonly deps: InvitationExpirySchedulerDependencies) {
    this.intervalMs = deps.intervalMs ?? INVITATION_EXPIRY_SWEEP_INTERVAL_MS;
  }

  start(): void {
    if (this.timer !== null) {
      return;
    }

    this.timer = setInterval(() => {
      void this.runOnce();
    }, this.intervalMs);

    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runOnce(): Promise<number | null> {
    if (this.running) {
      return null;
    }

    this.running = true;
    try {
      return await this.deps.runSweep();
    } catch (error) {
      this.deps.logger.error(error, 'Error al expirar invitaciones vencidas.');
      return null;
    } finally {
      this.running = false;
    }
  }
}
