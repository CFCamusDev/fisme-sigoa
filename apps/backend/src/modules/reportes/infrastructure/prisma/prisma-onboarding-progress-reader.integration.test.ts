import type { OnboardingMilestoneKey } from '@sigoa/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import {
  createCourseOfferingFixture,
  createTeacherFixture,
} from '../../../../test/factories/course-offerings.js';
import { createCourseMeasurementFixture } from '../../../../test/factories/course-measurements.js';
import {
  createImprovementActionFixture,
  createImprovementPlanFixture,
  createImprovementScenario,
} from '../../../../test/factories/improvement-actions.js';
import { createInstrumentFixture } from '../../../../test/factories/instruments.js';
import { createSemesterFixture } from '../../../../test/factories/semesters.js';
import { PrismaOnboardingProgressReader } from './prisma-onboarding-progress-reader.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const TODAY = '2026-12-10';
const TODAY_DATE = new Date(`${TODAY}T00:00:00.000Z`);

function dayOffset(days: number): Date {
  return new Date(TODAY_DATE.getTime() + days * DAY_MS);
}

describe('PrismaOnboardingProgressReader (PostgreSQL real, HU-095, T-095-12)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const reader = new PrismaOnboardingProgressReader(new PrismaUnitOfWork(prisma));

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  const count = (keys: readonly OnboardingMilestoneKey[], actorId = 'nobody') =>
    reader.count({ keys, actorId, today: TODAY, year: 2026 });

  it('returns zero for every milestone on an empty database and omits missing own actions', async () => {
    const counts = await count([
      'SEMESTER_CURRENT',
      'PARAMETERS_CURRENT',
      'RESPONSE_SCALE',
      'TEACHER_ACCOUNTS',
      'STUDY_PLAN_CURRENT',
      'OFFERING_WITH_TEACHER',
      'COMMITTEE_CURRENT',
      'CATALOG_CURRENT',
      'EXECUTION_THIS_YEAR',
      'INSTRUMENTS_PENDING',
      'MEASUREMENTS_PENDING',
      'IMPROVEMENT_PLAN_THIS_YEAR',
      'STAKEHOLDERS',
      'STAKEHOLDER_LIST',
      'SESSION_WITH_SURVEY',
      'MINUTES_IN_REVIEW_OR_SIGNED',
      'UNMET_WITHOUT_ACTION',
      'RESULTS_AVAILABLE',
      'MY_OFFERING',
      'MY_INSTRUMENT_SENT',
      'MY_INSTRUMENT_APPROVED',
      'MY_MEASUREMENT_SENT',
      'MY_MEASUREMENT_REVIEWED',
      'MY_ACTIONS_PENDING',
    ]);

    expect(counts.size).toBe(23);
    expect([...counts.values()].every((value) => value === 0)).toBe(true);
    expect(counts.has('MY_ACTIONS_PENDING')).toBe(false);
  });

  it('uses the semester containing today and ignores the others', async () => {
    const teacher = await createTeacherFixture(prisma);
    const { courseId } = await createCourseFixture(prisma);
    const past = await createSemesterFixture(prisma, {
      code: '2020-I',
      startDate: new Date('2020-03-01T00:00:00.000Z'),
      endDate: new Date('2020-07-31T00:00:00.000Z'),
    });
    await createCourseOfferingFixture(prisma, {
      courseId,
      semesterId: past.semesterId,
      teacherId: teacher.teacherId,
    });

    expect(
      (await count(['SEMESTER_CURRENT', 'OFFERING_WITH_TEACHER'])).get('SEMESTER_CURRENT'),
    ).toBe(0);

    const current = await createSemesterFixture(prisma, {
      code: '2026-II',
      startDate: dayOffset(-30),
      endDate: dayOffset(30),
    });
    await createCourseOfferingFixture(prisma, {
      courseId,
      semesterId: current.semesterId,
      teacherId: teacher.teacherId,
    });
    await createCourseOfferingFixture(prisma, {
      courseId,
      semesterId: current.semesterId,
      group: 'B',
    });

    const counts = await count(['SEMESTER_CURRENT', 'OFFERING_WITH_TEACHER']);
    expect(counts.get('SEMESTER_CURRENT')).toBe(1);
    expect(counts.get('OFFERING_WITH_TEACHER')).toBe(1);
  });

  it("counts only the actor's own offerings, instruments and measurements", async () => {
    const mine = await createTeacherFixture(prisma);
    const other = await createTeacherFixture(prisma);
    const { courseId } = await createCourseFixture(prisma);
    const current = await createSemesterFixture(prisma, {
      code: '2026-II',
      startDate: dayOffset(-30),
      endDate: dayOffset(30),
    });
    const myOffering = await createCourseOfferingFixture(prisma, {
      courseId,
      semesterId: current.semesterId,
      teacherId: mine.teacherId,
    });
    const otherOffering = await createCourseOfferingFixture(prisma, {
      courseId,
      semesterId: current.semesterId,
      teacherId: other.teacherId,
      group: 'B',
    });
    const approved = await createInstrumentFixture(prisma, {
      courseOfferingId: myOffering.courseOfferingId,
      status: 'APPROVED',
    });
    await createInstrumentFixture(prisma, {
      courseOfferingId: myOffering.courseOfferingId,
      status: 'PENDING_APPROVAL',
    });
    await createInstrumentFixture(prisma, {
      courseOfferingId: otherOffering.courseOfferingId,
      status: 'APPROVED',
    });
    await createCourseMeasurementFixture(prisma, {
      courseOfferingId: myOffering.courseOfferingId,
      instrumentId: approved.id,
      status: 'REVIEWED',
    });

    const counts = await count(
      [
        'MY_OFFERING',
        'MY_INSTRUMENT_SENT',
        'MY_INSTRUMENT_APPROVED',
        'MY_MEASUREMENT_SENT',
        'MY_MEASUREMENT_REVIEWED',
        'INSTRUMENTS_PENDING',
        'MEASUREMENTS_PENDING',
      ],
      mine.teacherId,
    );

    expect(counts.get('MY_OFFERING')).toBe(1);
    expect(counts.get('MY_INSTRUMENT_SENT')).toBe(2);
    expect(counts.get('MY_INSTRUMENT_APPROVED')).toBe(1);
    expect(counts.get('MY_MEASUREMENT_SENT')).toBe(1);
    expect(counts.get('MY_MEASUREMENT_REVIEWED')).toBe(1);
    expect(counts.get('INSTRUMENTS_PENDING')).toBe(1);
    expect(counts.get('MEASUREMENTS_PENDING')).toBe(0);
  });

  it('counts teacher accounts from active users with an own-scope instrument role', async () => {
    await createTeacherFixture(prisma);
    await createTeacherFixture(prisma, { status: 'INACTIVE' });
    await createTeacherFixture(prisma, { roleCode: null });

    expect((await count(['TEACHER_ACCOUNTS'])).get('TEACHER_ACCOUNTS')).toBe(1);
  });

  it('shows own actions only for a responsible member and counts the pending ones', async () => {
    const member = await createTeacherFixture(prisma);
    const scenario = await createImprovementScenario(prisma, { memberUserId: member.teacherId });

    expect((await count(['MY_ACTIONS_PENDING'], member.teacherId)).has('MY_ACTIONS_PENDING')).toBe(
      false,
    );

    const planId = await createImprovementPlanFixture(prisma, scenario);
    await createImprovementActionFixture(prisma, scenario, 1, {}, { status: 'IDENTIFIED' });
    await createImprovementActionFixture(prisma, scenario, 2, {}, { status: 'APPROVED', planId });

    const counts = await count(['MY_ACTIONS_PENDING', 'UNMET_WITHOUT_ACTION'], member.teacherId);
    expect(counts.get('MY_ACTIONS_PENDING')).toBe(1);
    expect(counts.get('UNMET_WITHOUT_ACTION')).toBe(0);
  });
});
