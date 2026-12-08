import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  MeasurementEnrollmentStatus,
  MeasurementRosterEnrollment,
  MeasurementRosterReader,
} from '../../domain/ports/measurement-roster-reader.js';

export class PrismaMeasurementRosterReader implements MeasurementRosterReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async listEnrollments(courseOfferingId: string): Promise<readonly MeasurementRosterEnrollment[]> {
    const rows = await this.dbProvider.get().enrollment.findMany({
      where: { courseOfferingId },
      select: {
        studentId: true,
        status: true,
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });

    return rows.map((row) => ({
      studentId: row.studentId,
      enrollmentStatus: row.status as MeasurementEnrollmentStatus,
    }));
  }
}
