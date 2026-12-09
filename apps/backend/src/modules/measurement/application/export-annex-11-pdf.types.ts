export interface ExportAnnex11PdfCommand {
  readonly measurementId: string;
  readonly actorId: string;
  readonly ip?: string;
}

export interface ExportAnnex11PdfResult {
  readonly pdf: Buffer;
  readonly fileName: string;
}
