export interface DownloadMinutesPdfQuery {
  readonly actorId: string;
  readonly ip?: string;
  readonly minutesId: string;
}

export interface DownloadMinutesPdfResult {
  readonly pdf: Buffer;
  readonly fileName: string;
}
