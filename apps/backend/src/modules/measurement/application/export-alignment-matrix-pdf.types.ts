export interface ExportAlignmentMatrixPdfCommand {
  readonly matrixId: string;
  readonly actorId: string;
  readonly ip?: string;
}

export interface ExportAlignmentMatrixPdfResult {
  readonly pdf: Buffer;
  readonly fileName: string;
}
