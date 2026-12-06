import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { Student } from '../../domain/entities/student.js';
import { StudentCodeAlreadyExistsError } from '../../domain/errors/student-code-already-exists-error.js';
import { StudentDniAlreadyExistsError } from '../../domain/errors/student-dni-already-exists-error.js';
import type {
  CreateStudentInput,
  StudentRepository,
} from '../../domain/ports/student-repository.js';
import { mapPrismaStudentRowToDomain } from './prisma-student-mapper.js';

function isUniqueViolation(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as { code?: string }).code === 'P2002';
}

function resolveUniqueConstraintField(error: unknown): 'code' | 'dni' | null {
  if (!error || typeof error !== 'object') {
    return null;
  }
  const meta = (error as { meta?: unknown }).meta;
  if (!meta) {
    return null;
  }
  const serialized = JSON.stringify(meta).toLowerCase();
  if (serialized.includes('students_dni_key') || serialized.includes('"dni"')) {
    return 'dni';
  }
  if (serialized.includes('students_code_key') || serialized.includes('"code"')) {
    return 'code';
  }
  return null;
}

export class PrismaStudentRepository implements StudentRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async findByCode(code: string): Promise<Student | null> {
    const row = await this.dbProvider.get().student.findUnique({
      where: { code },
    });

    return row ? mapPrismaStudentRowToDomain(row) : null;
  }

  async findByCodes(codes: readonly string[]): Promise<readonly Student[]> {
    if (codes.length === 0) {
      return [];
    }

    const rows = await this.dbProvider.get().student.findMany({
      where: { code: { in: [...codes] } },
    });

    return rows.map(mapPrismaStudentRowToDomain);
  }

  async findByDnis(dnis: readonly string[]): Promise<readonly Student[]> {
    if (dnis.length === 0) {
      return [];
    }

    const rows = await this.dbProvider.get().student.findMany({
      where: { dni: { in: [...dnis] } },
    });

    return rows.map(mapPrismaStudentRowToDomain);
  }

  async createManyIgnoringDuplicates(inputs: readonly CreateStudentInput[]): Promise<number> {
    if (inputs.length === 0) {
      return 0;
    }

    const result = await this.dbProvider.get().student.createMany({
      data: inputs.map((input) => ({
        ...(input.id ? { id: input.id } : {}),
        code: input.code,
        fullName: input.fullName,
        dni: input.dni,
        email: input.email,
        createdBy: input.actorId,
        updatedBy: null,
        createdAt: input.now,
        updatedAt: input.now,
      })),
      skipDuplicates: true,
    });

    return result.count;
  }

  async create(input: CreateStudentInput): Promise<Student> {
    try {
      const row = await this.dbProvider.get().student.create({
        data: {
          ...(input.id ? { id: input.id } : {}),
          code: input.code,
          fullName: input.fullName,
          dni: input.dni,
          email: input.email,
          createdBy: input.actorId,
          updatedBy: null,
          createdAt: input.now,
          updatedAt: input.now,
        },
      });

      return mapPrismaStudentRowToDomain(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        const field = resolveUniqueConstraintField(error);
        if (field === 'dni') {
          throw new StudentDniAlreadyExistsError();
        }
        if (field === 'code') {
          throw new StudentCodeAlreadyExistsError(input.code);
        }
        const existing = await this.findByCode(input.code);
        if (existing) {
          throw new StudentCodeAlreadyExistsError(input.code);
        }
        throw new StudentDniAlreadyExistsError();
      }
      throw error;
    }
  }
}
