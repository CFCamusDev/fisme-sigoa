import { describe, expect, it, vi } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createImprovementActionFixture,
  createImprovementScenario,
} from '../../../../test/factories/improvement-actions.js';
import { PrismaAuditLabelReader } from './prisma-audit-label-reader.js';

describe('PrismaAuditLabelReader Integration (PostgreSQL real, HU-096, T-096-16)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const labelReader = new PrismaAuditLabelReader(unitOfWork);

  it('issues one query per entity type', async () => {
    const scenario = await createImprovementScenario(prisma);
    const action1 = await createImprovementActionFixture(prisma, scenario, 1);
    const action2 = await createImprovementActionFixture(prisma, scenario, 2);
    const user = await prisma.user.create({
      data: {
        names: 'Carlos',
        firstSurname: 'Pérez',
        secondSurname: 'Gómez',
        email: 'carlos.audit@example.test',
      },
    });
    const resolution = await prisma.resolution.create({
      data: {
        type: 'IMPROVEMENT_PLAN',
        number: 'RD-PM-10/2027',
        issuedOn: new Date('2027-04-01T00:00:00.000Z'),
        status: 'REGISTERED',
        createdBy: 'seed',
      },
    });

    const actionSpy = vi.spyOn(prisma.improvementAction, 'findMany');
    const userSpy = vi.spyOn(prisma.user, 'findMany');
    const resolutionSpy = vi.spyOn(prisma.resolution, 'findMany');

    try {
      const labels = await labelReader.resolveEntityLabels([
        { entity: 'ImprovementAction', entityId: action1 },
        { entity: 'ImprovementAction', entityId: action2 },
        { entity: 'User', entityId: user.id },
        { entity: 'Resolution', entityId: resolution.id },
      ]);

      expect(actionSpy).toHaveBeenCalledTimes(1);
      expect(userSpy).toHaveBeenCalledTimes(1);
      expect(resolutionSpy).toHaveBeenCalledTimes(1);
      expect(labels.get(`ImprovementAction:${action1}`)).toMatch(/^AM-.*-01\/2027$/);
      expect(labels.get(`ImprovementAction:${action2}`)).toMatch(/^AM-.*-02\/2027$/);
      expect(labels.get(`User:${user.id}`)).toBe('Carlos Pérez Gómez');
      expect(labels.get(`Resolution:${resolution.id}`)).toBe('RD-PM-10/2027');
    } finally {
      actionSpy.mockRestore();
      userSpy.mockRestore();
      resolutionSpy.mockRestore();
    }
  }, 5_000);

  it('labels backup, session, instrument, committee, offering and study plan', async () => {
    const program = await prisma.program.create({
      data: { code: 'EPIS-AUD', name: 'Sistemas', faculty: 'FISME' },
    });
    const semester = await prisma.semester.create({
      data: {
        code: '2027-I',
        startDate: new Date('2027-03-01T00:00:00.000Z'),
        endDate: new Date('2027-07-31T00:00:00.000Z'),
      },
    });
    const backup = await prisma.backupRecord.create({
      data: {
        type: 'MANUAL',
        status: 'COMPLETED',
        fileName: 'sigoa-2027-04-01.dump',
        sizeBytes: 1024n,
        sha256: 'a'.repeat(64),
        startedAt: new Date('2027-04-01T10:00:00.000Z'),
        completedAt: new Date('2027-04-01T10:01:00.000Z'),
      },
    });
    const session = await prisma.session.create({
      data: {
        stakeholderType: 'EMPLOYER',
        sessionDate: new Date('2027-05-15T00:00:00.000Z'),
        startTime: '15:00',
        modality: 'VIRTUAL',
        meetingUrl: 'https://meet.example.test/sala',
        recordingUrl: 'https://rec.example.test/sala',
        createdBy: 'seed',
      },
    });
    const committee = await prisma.qualityCommittee.create({
      data: {
        programId: program.id,
        periodStart: new Date('2027-01-01T00:00:00.000Z'),
        periodEnd: new Date('2027-12-31T00:00:00.000Z'),
        createdBy: 'seed',
      },
    });
    const studyPlan = await prisma.studyPlan.create({
      data: {
        programId: program.id,
        curriculumNumber: 3,
        version: 2,
        status: 'CURRENT',
        createdBy: 'seed',
      },
    });
    const course = await prisma.course.create({
      data: {
        studyPlanId: studyPlan.id,
        cycle: 5,
        code: 'SI-501',
        name: 'Ingeniería de Software',
        credits: 4,
        createdBy: 'seed',
      },
    });
    const offering = await prisma.courseOffering.create({
      data: {
        courseId: course.id,
        semesterId: semester.id,
        group: 'A',
        createdBy: 'seed',
      },
    });
    const instrument = await prisma.instrument.create({
      data: {
        courseOfferingId: offering.id,
        type: 'RUBRIC',
        title: 'Rúbrica Proyecto',
        version: 2,
        status: 'DRAFT',
        maxScore: 20,
        createdBy: 'seed',
      },
    });

    const labels = await labelReader.resolveEntityLabels([
      { entity: 'BackupRecord', entityId: backup.id },
      { entity: 'Session', entityId: session.id },
      { entity: 'QualityCommittee', entityId: committee.id },
      { entity: 'StudyPlan', entityId: studyPlan.id },
      { entity: 'CourseOffering', entityId: offering.id },
      { entity: 'Instrument', entityId: instrument.id },
    ]);

    expect(labels.get(`BackupRecord:${backup.id}`)).toBe('sigoa-2027-04-01.dump');
    expect(labels.get(`Session:${session.id}`)).toBe('15/05/2027 · Empleadores');
    expect(labels.get(`QualityCommittee:${committee.id}`)).toBe(
      'EPIS-AUD · 01/01/2027 – 31/12/2027',
    );
    expect(labels.get(`StudyPlan:${studyPlan.id}`)).toBe('EPIS-AUD · plan 3 v2');
    expect(labels.get(`CourseOffering:${offering.id}`)).toBe(
      'SI-501 · Ingeniería de Software · grupo A · 2027-I',
    );
    expect(labels.get(`Instrument:${instrument.id}`)).toBe('Rúbrica Proyecto v2');
  }, 5_000);

  it('labels session and activation tokens with the user and never the hash', async () => {
    const user = await prisma.user.create({
      data: {
        names: 'Lucía',
        firstSurname: 'Torres',
        secondSurname: null,
        email: 'lucia.tokens@example.test',
      },
    });
    const refresh = await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: 'secret-refresh-hash-do-not-leak',
        expiresAt: new Date('2027-12-31T00:00:00.000Z'),
      },
    });
    const activation = await prisma.activationToken.create({
      data: {
        userId: user.id,
        tokenHash: 'secret-activation-hash-do-not-leak',
        expiresAt: new Date('2027-12-31T00:00:00.000Z'),
      },
    });

    const labels = await labelReader.resolveEntityLabels([
      { entity: 'RefreshToken', entityId: refresh.id },
      { entity: 'ActivationToken', entityId: activation.id },
    ]);

    const refreshLabel = labels.get(`RefreshToken:${refresh.id}`);
    const activationLabel = labels.get(`ActivationToken:${activation.id}`);
    expect(refreshLabel).toBe('Sesión de usuario · Lucía Torres');
    expect(activationLabel).toBe('Activación de cuenta · Lucía Torres');
    expect(refreshLabel).not.toContain('secret-refresh-hash');
    expect(activationLabel).not.toContain('secret-activation-hash');
  }, 5_000);
});
