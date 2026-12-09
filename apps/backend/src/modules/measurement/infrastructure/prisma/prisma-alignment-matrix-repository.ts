import { randomUUID } from 'node:crypto';
import type { AlignmentMatrix as PrismaAlignmentMatrixRow } from '../../../../shared/prisma/generated/client.js';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { AlignmentMatrix } from '../../domain/entities/alignment-matrix.js';
import type {
  AlignmentMatrixRepository,
  CreateAlignmentMatrixIfAbsentInput,
  CreateAlignmentMatrixIfAbsentResult,
  UpdateAlignmentMarkScaleInput,
} from '../../domain/ports/alignment-matrix-repository.js';
import { mapPrismaAlignmentMatrixRowToDomain } from './prisma-alignment-matrix-mapper.js';

export class PrismaAlignmentMatrixRepository implements AlignmentMatrixRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async findById(id: string): Promise<AlignmentMatrix | null> {
    const row = await this.dbProvider.get().alignmentMatrix.findUnique({
      where: { id },
    });

    return row ? mapPrismaAlignmentMatrixRowToDomain(row) : null;
  }

  async findByIdForUpdate(id: string): Promise<AlignmentMatrix | null> {
    const rows = await this.dbProvider.get().$queryRaw<PrismaAlignmentMatrixRow[]>`
      SELECT
        "id",
        "studyPlanId",
        "catalogVersionId",
        "markScale",
        "createdBy",
        "updatedBy",
        "createdAt",
        "updatedAt"
      FROM "alignment_matrices"
      WHERE "id" = ${id}
      FOR UPDATE
    `;

    const row = rows[0];
    return row ? mapPrismaAlignmentMatrixRowToDomain(row) : null;
  }

  async findByPlanAndCatalog(
    studyPlanId: string,
    catalogVersionId: string,
  ): Promise<AlignmentMatrix | null> {
    const row = await this.dbProvider.get().alignmentMatrix.findUnique({
      where: {
        studyPlanId_catalogVersionId: {
          studyPlanId,
          catalogVersionId,
        },
      },
    });

    return row ? mapPrismaAlignmentMatrixRowToDomain(row) : null;
  }

  async createIfAbsent(
    input: CreateAlignmentMatrixIfAbsentInput,
  ): Promise<CreateAlignmentMatrixIfAbsentResult> {
    const db = this.dbProvider.get();
    const id = randomUUID();
    const now = new Date();
    const scaleJson = JSON.stringify(input.markScale.toLabels());

    const insertedCount = await db.$executeRaw`
      INSERT INTO "alignment_matrices" (
        "id",
        "studyPlanId",
        "catalogVersionId",
        "markScale",
        "createdBy",
        "updatedBy",
        "createdAt",
        "updatedAt"
      )
      VALUES (
        ${id},
        ${input.studyPlanId},
        ${input.catalogVersionId},
        ${scaleJson}::jsonb,
        ${input.actorId},
        ${null},
        ${now},
        ${now}
      )
      ON CONFLICT ("studyPlanId", "catalogVersionId") DO NOTHING
    `;

    const matrix = await this.findByPlanAndCatalog(input.studyPlanId, input.catalogVersionId);
    if (!matrix) {
      throw new Error(
        `No se pudo recuperar la matriz de alineamiento para el plan «${input.studyPlanId}».`,
      );
    }

    return {
      matrix,
      created: insertedCount > 0,
    };
  }

  async updateMarkScale(input: UpdateAlignmentMarkScaleInput): Promise<AlignmentMatrix> {
    const row = await this.dbProvider.get().alignmentMatrix.update({
      where: { id: input.id },
      data: {
        markScale: [...input.markScale.toLabels()],
        updatedBy: input.actorId,
      },
    });

    return mapPrismaAlignmentMatrixRowToDomain(row);
  }
}
