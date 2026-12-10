export interface ExportImprovementPlanAnnexCommand {
  readonly planId: string;
  readonly actorId: string;
  readonly ip?: string | undefined;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export interface ExportImprovementPlanAnnexResult {
  readonly pdf: Buffer;
  readonly fileName: string;
}
