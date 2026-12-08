import { PARAMETER_CATALOG } from '../../modules/parameters/domain/policies/parameter-catalog.js';
import type { PrismaClient } from '../../shared/prisma/generated/client.js';

/** Siembra todos los parámetros del catálogo con su valor por defecto (vigentes desde siempre). */
export async function seedDefaultParameters(prisma: PrismaClient): Promise<void> {
  await prisma.parameter.createMany({
    data: Object.values(PARAMETER_CATALOG).map((definition) => ({
      key: definition.key,
      value: definition.defaultValue,
      effectiveFromSemesterId: null,
      createdBy: 'SEED',
    })),
  });
}
