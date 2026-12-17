import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { IMPROVEMENT_ACTION_RESOURCE_TYPE } from '../../domain/ports/improvement-permission-checker.js';

export type ImprovementActionOwnershipStatus = 'OWNER' | 'NOT_OWNER' | 'NOT_FOUND';

/**
 * Resuelve si un usuario es el responsable de una acción de mejora (`IMPROVEMENT_ACTION`, RF-066,
 * CA3): el responsable es un miembro del Comité cuyo usuario vinculado es el actor. Un miembro sin
 * usuario vinculado no es dueño de nada.
 */
export class PrismaImprovementActionOwnershipResolver {
  readonly resourceType = IMPROVEMENT_ACTION_RESOURCE_TYPE;

  constructor(private readonly dbProvider: DbProvider) {}

  async resolveOwnership(
    actorId: string,
    resourceId: string,
  ): Promise<ImprovementActionOwnershipStatus> {
    const row = await this.dbProvider.get().improvementAction.findUnique({
      where: { id: resourceId },
      select: { responsibleMember: { select: { userId: true } } },
    });

    if (!row) {
      return 'NOT_FOUND';
    }
    const responsibleUserId = row.responsibleMember.userId;
    return responsibleUserId !== null && responsibleUserId === actorId ? 'OWNER' : 'NOT_OWNER';
  }
}
