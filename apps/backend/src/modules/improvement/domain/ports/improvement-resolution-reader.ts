export interface ImprovementResolutionSnapshot {
  readonly id: string;
  readonly type: string;
  readonly status: string;
  readonly number: string;
}

export interface ImprovementResolutionReader {
  /**
   * Lee la resolución bloqueándola con `FOR SHARE` dentro de una transacción para evitar carreras
   * entre el envío a aprobación de un plan y la aprobación concurrente de la resolución.
   */
  findByIdForShare(resolutionId: string): Promise<ImprovementResolutionSnapshot | null>;
}
