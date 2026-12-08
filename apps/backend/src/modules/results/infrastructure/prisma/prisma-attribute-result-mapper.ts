import type {
  AttributeResult as PrismaAttributeResultRow,
  GraduateAttribute as PrismaGraduateAttributeRow,
} from '../../../../shared/prisma/generated/client.js';
import type {
  AttributeResult,
  AttributeResultSnapshot,
} from '../../domain/entities/attribute-result.js';

export type AttributeResultRowWithAttribute = PrismaAttributeResultRow & {
  attribute: Pick<PrismaGraduateAttributeRow, 'code' | 'name'>;
};

export function mapPrismaAttributeResultRowToDomain(
  row: AttributeResultRowWithAttribute,
): AttributeResult {
  return {
    id: row.id,
    semesterId: row.semesterId,
    attributeId: row.attributeId,
    attributeCode: row.attribute.code,
    attributeName: row.attribute.name,
    version: row.version,
    supersedesId: row.supersedesId,
    directAchievement: row.directAchievement === null ? null : row.directAchievement.toNumber(),
    indirectAchievement:
      row.indirectAchievement === null ? null : row.indirectAchievement.toNumber(),
    combinedAchievement: row.combinedAchievement.toNumber(),
    target: row.target,
    meetsTarget: row.meetsTarget,
    incomplete: row.incomplete,
    parametersSnapshot: row.parametersSnapshot as unknown as AttributeResultSnapshot,
    calculatedBy: row.calculatedBy,
    calculatedAt: row.calculatedAt,
  };
}
