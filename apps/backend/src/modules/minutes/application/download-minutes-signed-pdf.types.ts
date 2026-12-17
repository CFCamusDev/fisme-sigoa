export interface DownloadMinutesSignedPdfQuery {
  readonly actorId: string;
  readonly ip?: string;
  readonly minutesId: string;
}

export interface DownloadMinutesSignedPdfResult {
  readonly pdf: Buffer;
  readonly fileName: string;
}
