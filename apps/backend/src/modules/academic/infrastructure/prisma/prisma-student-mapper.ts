import type { Student as PrismaStudentRow } from '../../../../shared/prisma/generated/client.js';
import type { Student } from '../../domain/entities/student.js';

export function mapPrismaStudentRowToDomain(row: PrismaStudentRow): Student {
  return {
    id: row.id,
    code: row.code,
    fullName: row.fullName,
    dni: row.dni,
    email: row.email,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
