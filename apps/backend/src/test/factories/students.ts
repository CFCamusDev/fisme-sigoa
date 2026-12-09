import type { EnrollmentStatus, PrismaClient } from '../../shared/prisma/generated/client.js';
import { createCourseOfferingFixture } from './course-offerings.js';

export interface StudentFixtureOptions {
  readonly id?: string;
  readonly code?: string;
  readonly fullName?: string;
  readonly dni?: string | null;
  readonly email?: string | null;
  readonly actorId?: string;
}

export interface StudentFixture {
  readonly studentId: string;
  readonly code: string;
  readonly fullName: string;
  readonly dni: string | null;
  readonly email: string | null;
}

let studentCounter = 0;

/**
 * Crea un `Student` mínimo en BD con datos ficticios para pruebas de integración.
 */
export async function createStudentFixture(
  prisma: PrismaClient,
  options: StudentFixtureOptions = {},
): Promise<StudentFixture> {
  studentCounter += 1;
  const code = options.code ?? `TST-${String(studentCounter).padStart(4, '0')}`;
  const fullName = options.fullName ?? `Estudiante ${studentCounter} Prueba`;
  const dni = options.dni === undefined ? null : options.dni;
  const email = options.email === undefined ? null : options.email;

  const student = await prisma.student.create({
    data: {
      ...(options.id ? { id: options.id } : {}),
      code,
      fullName,
      dni,
      email,
      createdBy: options.actorId ?? 'SEED',
      updatedBy: null,
    },
  });

  return {
    studentId: student.id,
    code: student.code,
    fullName: student.fullName,
    dni: student.dni,
    email: student.email,
  };
}

export interface EnrollmentFixtureOptions {
  readonly id?: string;
  readonly courseOfferingId?: string;
  readonly studentId?: string;
  readonly status?: EnrollmentStatus;
  readonly actorId?: string;
}

export interface EnrollmentFixture {
  readonly enrollmentId: string;
  readonly courseOfferingId: string;
  readonly studentId: string;
  readonly status: EnrollmentStatus;
}

/**
 * Crea un `Enrollment` mínimo en BD (y su curso del semestre / estudiante si no se pasan).
 */
export async function createEnrollmentFixture(
  prisma: PrismaClient,
  options: EnrollmentFixtureOptions = {},
): Promise<EnrollmentFixture> {
  const courseOfferingId =
    options.courseOfferingId ?? (await createCourseOfferingFixture(prisma)).courseOfferingId;
  const studentId = options.studentId ?? (await createStudentFixture(prisma)).studentId;
  const status = options.status ?? 'ACTIVE';

  const enrollment = await prisma.enrollment.create({
    data: {
      ...(options.id ? { id: options.id } : {}),
      courseOfferingId,
      studentId,
      status,
      createdBy: options.actorId ?? 'SEED',
      updatedBy: null,
    },
  });

  return {
    enrollmentId: enrollment.id,
    courseOfferingId: enrollment.courseOfferingId,
    studentId: enrollment.studentId,
    status: enrollment.status,
  };
}
