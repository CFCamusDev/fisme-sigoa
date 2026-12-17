import { auditActorsResponseSchema, type AuditActorsResponseDto } from '@sigoa/shared';
import type { AuditAccessChecker } from '../domain/ports/audit-access-checker.js';
import type { AuditLabelReader } from '../domain/ports/audit-label-reader.js';

export interface SearchAuditActorsCommand {
  readonly actorId: string;
  readonly search?: string | undefined;
  readonly limit: number;
  readonly meta?: { method?: string; route?: string };
}

export interface SearchAuditActorsDependencies {
  readonly accessChecker: AuditAccessChecker;
  readonly labelReader: AuditLabelReader;
}

/**
 * Busca actores (usuarios y «Sistema») por nombre para el filtro de auditoría (HU-096, INC-1).
 * Solo lectura: verifica `auditoria.ver` Global y devuelve únicamente `{ id, name }`.
 */
export class SearchAuditActorsUseCase {
  constructor(private readonly deps: SearchAuditActorsDependencies) {}

  async execute(command: SearchAuditActorsCommand): Promise<AuditActorsResponseDto> {
    await this.deps.accessChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'auditoria.ver',
      scope: 'GLOBAL',
      ...(command.meta ? { meta: command.meta } : {}),
    });

    const items = await this.deps.labelReader.searchActors({
      search: command.search,
      limit: command.limit,
    });

    return auditActorsResponseSchema.parse({ items });
  }
}
