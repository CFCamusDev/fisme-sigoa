export interface AuditEntityRef {
  readonly entity: string;
  readonly entityId: string;
}

/**
 * Resuelve nombres legibles de actores y etiquetas identificatorias de entidades para la consulta
 * de auditoría (HU-096, T-096-16), sin acoplar el módulo a otros dominios (AGENTS §4.1).
 */
export interface AuditLabelReader {
  resolveActorNames(actors: readonly string[]): Promise<Map<string, string>>;
  resolveEntityLabels(refs: readonly AuditEntityRef[]): Promise<Map<string, string>>;
}
