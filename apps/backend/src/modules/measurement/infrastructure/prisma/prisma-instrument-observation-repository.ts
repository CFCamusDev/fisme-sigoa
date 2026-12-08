import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { InstrumentObservation } from '../../domain/entities/instrument-observation.js';
import type {
  CreateInstrumentObservationInput,
  InstrumentObservationRepository,
} from '../../domain/ports/instrument-observation-repository.js';
import { mapPrismaInstrumentObservationRowToDomain } from './prisma-instrument-observation-mapper.js';

export class PrismaInstrumentObservationRepository implements InstrumentObservationRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async create(input: CreateInstrumentObservationInput): Promise<InstrumentObservation> {
    const row = await this.dbProvider.get().instrumentObservation.create({
      data: {
        instrumentId: input.instrumentId,
        comment: input.comment,
        observedBy: input.observedBy,
      },
    });

    return mapPrismaInstrumentObservationRowToDomain(row);
  }

  async findLatest(instrumentId: string): Promise<InstrumentObservation | null> {
    const row = await this.dbProvider.get().instrumentObservation.findFirst({
      where: { instrumentId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    return row ? mapPrismaInstrumentObservationRowToDomain(row) : null;
  }
}
