import type { MinutesContributionEdit } from '../domain/policies/minutes-edit.js';

export interface EditMinutesCommand {
  readonly actorId: string;
  readonly ip?: string | null;
  readonly minutesId: string;
  /** `updatedAt` que la persona leyó; si el acta cambió desde entonces, la edición falla (409). */
  readonly expectedUpdatedAt: Date;
  readonly agenda: readonly string[];
  readonly contributions: readonly MinutesContributionEdit[];
}
