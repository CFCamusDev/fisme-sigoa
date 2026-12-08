import type { PrismaClient } from '../../../../../shared/prisma/generated/client.js';
import {
  calculateInstrumentMaxScore,
  validateInstrumentCriteria,
} from '../../../domain/policies/instrument-scoring.js';
import { INSTRUMENT_EXAMPLES } from './instrument-examples.js';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

/**
 * Seed idempotente de los cuatro instrumentos de ejemplo institucionales (HU-055, INC-2).
 * Calcula el puntaje máximo desde el dominio y los inserta en estado APPROVED sin curso.
 */
export async function seedInstrumentExamples(prisma: PrismaClient): Promise<void> {
  for (const example of INSTRUMENT_EXAMPLES) {
    validateInstrumentCriteria(example.type, example.criteria);
    const maxScore = calculateInstrumentMaxScore(example.criteria);

    const existing = await prisma.instrument.findUnique({
      where: { exampleCode: example.exampleCode },
      select: { id: true },
    });
    if (existing) {
      continue;
    }

    try {
      await prisma.instrument.create({
        data: {
          exampleCode: example.exampleCode,
          type: example.type,
          title: example.title,
          version: 1,
          status: 'APPROVED',
          maxScore,
          criteria: {
            create: example.criteria.map((criterion, criterionIndex) => ({
              order: criterionIndex + 1,
              description: criterion.description,
              levels: {
                create: criterion.levels.map((level, levelIndex) => ({
                  order: levelIndex + 1,
                  label: level.label,
                  descriptor: level.descriptor,
                  score: level.score,
                })),
              },
            })),
          },
        },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
    }
  }
}
