import type { Annex11ResponseDto } from '@sigoa/shared';

export interface GenerateAnnex11Command {
  readonly measurementId: string;
  readonly actorId: string;
  readonly ip?: string;
}

export type GenerateAnnex11Result = Annex11ResponseDto;
