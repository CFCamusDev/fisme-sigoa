export interface AuditEntityRef {
  readonly entity: string;
  readonly entityId: string;
}

export interface AuditActorOption {
  readonly id: string;
  readonly name: string;
}

export interface SearchAuditActorsQuery {
  readonly search?: string | undefined;
  readonly limit: number;
}

/**
 * Resuelve nombres legibles de actores y etiquetas identificatorias de entidades para la consulta
 * de auditoría (HU-096, T-096-16, INC-1), sin acoplar el módulo a otros dominios (AGENTS §4.1).
 */
export interface AuditLabelReader {
  resolveActorNames(actors: readonly string[]): Promise<Map<string, string>>;
  resolveEntityLabels(refs: readonly AuditEntityRef[]): Promise<Map<string, string>>;
  searchActors(query: SearchAuditActorsQuery): Promise<readonly AuditActorOption[]>;
}
