import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { ConvocationActorReader } from '../../domain/ports/convocation-actor-reader.js';

export class PrismaConvocationActorReader implements ConvocationActorReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findNames(userIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const ids = [...new Set(userIds)];
    if (ids.length === 0) {
      return new Map();
    }
    const users = await this.dbProvider.get().user.findMany({
      where: { id: { in: ids } },
      select: { id: true, names: true, firstSurname: true, secondSurname: true },
    });
    return new Map(
      users.map((user) => [
        user.id,
        [user.names, user.firstSurname, user.secondSurname].filter(Boolean).join(' '),
      ]),
    );
  }
}
