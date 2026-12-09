import type { PrismaClient, UserStatus } from '../../shared/prisma/generated/client.js';
import { grantRole } from './authorization.js';
import { createCourseFixture } from './courses.js';
import { createSemesterFixture } from './semesters.js';

export interface TeacherFixtureOptions {
  readonly id?: string;
  readonly names?: string;
  readonly firstSurname?: string;
  readonly secondSurname?: string | null;
  readonly email?: string;
  readonly status?: UserStatus;
  readonly roleCode?: string | null;
}

export interface TeacherFixture {
  readonly teacherId: string;
  readonly fullName: string;
}

let teacherCounter = 0;

/**
 * Crea un usuario en BD (por defecto `ACTIVE` con rol `TEACHER`) para pruebas de integración.
 * Requiere que `seedAuthorizationFast(prisma)` haya sembrado los roles previamente.
 */
export async function createTeacherFixture(
  prisma: PrismaClient,
  options: TeacherFixtureOptions = {},
): Promise<TeacherFixture> {
  teacherCounter += 1;
  const names = options.names ?? `Docente ${teacherCounter}`;
  const firstSurname = options.firstSurname ?? `Prueba ${teacherCounter}`;
  const secondSurname = options.secondSurname === undefined ? 'Test' : options.secondSurname;
  const email = options.email ?? `teacher-${teacherCounter}-${Date.now()}@example.test`;

  const user = await prisma.user.create({
    data: {
      ...(options.id ? { id: options.id } : {}),
      names,
      firstSurname,
      secondSurname,
      email,
      status: options.status ?? 'ACTIVE',
      createdBy: 'SEED',
    },
  });

  const roleCode = options.roleCode === undefined ? 'TEACHER' : options.roleCode;
  if (roleCode) {
    await grantRole(prisma, user.id, roleCode);
  }

  const fullName = [names, firstSurname, secondSurname]
    .filter((part): part is string => !!part && part.trim().length > 0)
    .join(' ');

  return {
    teacherId: user.id,
    fullName,
  };
}

export interface CourseOfferingFixtureOptions {
  readonly id?: string;
  readonly courseId?: string;
  readonly semesterId?: string;
  readonly group?: string;
  readonly teacherId?: string | null;
  readonly actorId?: string;
}

export interface CourseOfferingFixture {
  readonly courseOfferingId: string;
  readonly courseId: string;
  readonly semesterId: string;
  readonly group: string;
  readonly teacherId: string | null;
}

/**
 * Crea un `CourseOffering` mínimo en BD (y su curso/semestre si no se pasan).
 */
export async function createCourseOfferingFixture(
  prisma: PrismaClient,
  options: CourseOfferingFixtureOptions = {},
): Promise<CourseOfferingFixture> {
  const courseId = options.courseId ?? (await createCourseFixture(prisma)).courseId;
  const semesterId = options.semesterId ?? (await createSemesterFixture(prisma)).semesterId;
  const group = options.group ?? 'A';
  const teacherId = options.teacherId ?? null;

  const offering = await prisma.courseOffering.create({
    data: {
      ...(options.id ? { id: options.id } : {}),
      courseId,
      semesterId,
      group,
      teacherId,
      createdBy: options.actorId ?? 'SEED',
      updatedBy: null,
    },
  });

  return {
    courseOfferingId: offering.id,
    courseId,
    semesterId,
    group: offering.group,
    teacherId: offering.teacherId,
  };
}
