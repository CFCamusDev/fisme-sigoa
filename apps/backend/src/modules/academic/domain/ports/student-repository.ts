import type { Student } from '../entities/student.js';

export interface CreateStudentInput {
  readonly id?: string;
  readonly code: string;
  readonly fullName: string;
  readonly dni: string | null;
  readonly email: string | null;
  readonly actorId: string;
  readonly now: Date;
}

export interface StudentRepository {
  findByCode(code: string): Promise<Student | null>;
  findByCodes(codes: readonly string[]): Promise<readonly Student[]>;
  findByDnis(dnis: readonly string[]): Promise<readonly Student[]>;
  createManyIgnoringDuplicates(inputs: readonly CreateStudentInput[]): Promise<number>;
  create(input: CreateStudentInput): Promise<Student>;
}
