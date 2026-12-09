import { afterEach, describe, expect, it } from 'vitest';
import { getTestDatabaseUrl } from '../db/assert-test-database.js';
import { useTestDatabase } from '../db/use-test-database.js';
import { createE2ESeeder, type E2ESeeder } from './e2e-seeder.js';
import { seedE2EUser } from './seed-e2e-user.js';

describe('createE2ESeeder (HU-080, T-080-16)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  let seeder: E2ESeeder | null = null;

  function getSeeder(): E2ESeeder {
    if (!seeder) {
      seeder = createE2ESeeder(getTestDatabaseUrl());
    }
    return seeder;
  }

  afterEach(async () => {
    if (seeder) {
      await seeder.close();
      seeder = null;
    }
  });

  it('seeds the same user rows as seedE2EUser', async () => {
    const cliEmail = `cli-${Date.now()}@example.test`;
    const inProcEmail = `inproc-${Date.now()}@example.test`;

    await seedE2EUser({
      email: cliEmail,
      names: 'Usuario CLI',
      firstSurname: 'Comparacion',
      roles: ['ADMINISTRATOR'],
    });
    await getSeeder().seedUser({
      email: inProcEmail,
      names: 'Usuario Proceso',
      firstSurname: 'Comparacion',
      roles: ['ADMINISTRATOR'],
    });

    const [cliUser, inProcUser] = await Promise.all([
      prisma.user.findUnique({
        where: { email: cliEmail },
        include: { userRoles: { include: { role: true } } },
      }),
      prisma.user.findUnique({
        where: { email: inProcEmail },
        include: { userRoles: { include: { role: true } } },
      }),
    ]);

    expect(cliUser?.status).toBe('ACTIVE');
    expect(inProcUser?.status).toBe(cliUser?.status);
    expect(inProcUser?.userRoles.map((ur) => ur.role.code)).toEqual(
      cliUser?.userRoles.map((ur) => ur.role.code),
    );
  });

  it('resets and seeds the catalog and resolutions', async () => {
    const s = getSeeder();
    await s.seedUser({ email: `cat-${Date.now()}@example.test`, roles: ['ADMINISTRATOR'] });
    await s.resetCatalog();
    expect(await prisma.catalogVersion.count()).toBe(0);

    await s.seedCurrentCatalog();
    expect(await prisma.catalogVersion.count({ where: { status: 'APPROVED' } })).toBe(1);

    await s.seedInValidationCatalogVersion();
    expect(await prisma.catalogVersion.count({ where: { status: 'IN_VALIDATION' } })).toBe(1);

    await s.seedResolution({ number: 'RES-E2E-01', status: 'REGISTERED' });
    expect(await prisma.resolution.count({ where: { number: 'RES-E2E-01' } })).toBe(1);

    await s.resetResolutions();
    expect(await prisma.resolution.count()).toBe(0);

    await s.resetCatalog();
    await s.seedCurrentCatalog();
    await s.seedHistoricalCatalog();
    expect(await prisma.catalogVersion.count({ where: { status: 'HISTORICAL' } })).toBe(1);
    expect(await prisma.resolution.count({ where: { status: 'APPROVED' } })).toBe(2);

    await s.resetCatalog();
    expect(await prisma.catalogVersion.count()).toBe(0);
    expect(await prisma.resolution.count()).toBe(0);
  });

  it('seeds and resets templates', async () => {
    const s = getSeeder();
    await s.resetTemplates();
    expect(await prisma.template.count()).toBe(0);

    const id = await s.seedTemplate({ withDraft: true });
    expect(id).toBe('e2e-template-1');
    expect(await prisma.template.count({ where: { id } })).toBe(1);
    expect(await prisma.templateVersion.count({ where: { templateId: id } })).toBe(2);

    await s.resetTemplates();
    expect(await prisma.template.count()).toBe(0);
  });

  it('counts users by surname', async () => {
    const s = getSeeder();
    const surname = `Aislamiento-${Date.now()}`;
    await s.seedUser({ email: `u1-${Date.now()}@example.test`, firstSurname: surname });
    await s.seedUser({ email: `u2-${Date.now()}@example.test`, firstSurname: surname });

    expect(await s.countUsersBySurname(surname)).toBe(2);
    expect(await s.countUsersBySurname(`${surname}-ninguno`)).toBe(0);
  });

  it('seeds and resets stakeholders', async () => {
    const s = getSeeder();
    const id = await s.seedStakeholder({
      kind: 'INSTITUTION',
      fullName: 'Empresa E2E SAC',
      ruc: '20111222333',
      sector: 'Software',
      position: 'Gerente',
      email: 'e2e@example.test',
      mobile: '987654321',
    });

    expect(id).toBeTruthy();
    expect(await prisma.stakeholder.count({ where: { id } })).toBe(1);

    await s.resetStakeholders();
    expect(await prisma.stakeholder.count()).toBe(0);
  });

  it('builds an import file with the headers of the list type', async () => {
    const s = getSeeder();
    const base64 = await s.buildStakeholderImportFile({
      listType: 'TEACHER',
      rows: [['71234567', 'Docente E2E', 'docente@example.test', '912345678']],
    });
    const buffer = Buffer.from(base64, 'base64');
    expect(buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(true);
  });

  it('seeds a session linked to two open executions with published survey templates', async () => {
    const s = getSeeder();
    const seeded = await s.seedSurveySession();

    const session = await prisma.session.findUniqueOrThrow({
      where: { id: seeded.sessionId },
      include: { executions: { include: { processExecution: true } } },
    });

    expect(session.executions).toHaveLength(2);
    expect(session.executions.every((link) => link.processExecution.status === 'IN_PROGRESS')).toBe(
      true,
    );
    expect(await prisma.templateVersion.count({ where: { status: 'PUBLISHED' } })).toBeGreaterThan(
      0,
    );
  });

  it('seeds a session ready for minutes generation', async () => {
    const s = getSeeder();
    const seeded = await s.seedMinutesSession();

    const surveys = await prisma.survey.findMany({
      where: { sessionId: seeded.sessionId },
      include: { result: true },
    });
    expect(surveys).toHaveLength(1);
    expect(surveys[0]?.status).toBe('CLOSED');
    expect(surveys[0]?.result).not.toBeNull();
    const committee = await prisma.qualityCommittee.findFirstOrThrow({
      include: { members: true },
    });
    expect(committee.members.map((m) => m.position)).toEqual(['PRESIDENT']);
    expect(
      await prisma.templateVersion.count({
        where: { status: 'PUBLISHED', template: { code: 'ACTA' } },
      }),
    ).toBe(1);
  });

  it('seeds a published public survey with invitations, session link, and Annex 3 list', async () => {
    const s = getSeeder();
    const seeded = await s.seedPublicSurvey();

    expect(seeded.surveyId).toBeTruthy();
    expect(await prisma.invitation.count({ where: { surveyId: seeded.surveyId } })).toBe(2);
    expect(
      await prisma.surveySessionLink.count({
        where: { surveyId: seeded.surveyId, tokenHash: { not: null } },
      }),
    ).toBe(1);
    expect(await prisma.stakeholderListMember.count()).toBe(3);
  });

  it('seeds an instrument course and examples', async () => {
    const s = getSeeder();
    const teacherEmail = `docente-inst-${Date.now()}@example.test`;
    await s.seedUser({ email: teacherEmail, roles: ['TEACHER'] });

    const seeded = await s.seedInstrumentCourse({ teacherEmail });

    expect(seeded.offeringId).toBeTruthy();
    expect(seeded.courseName).toBe('Tesis II');
    expect(await prisma.instrument.count({ where: { exampleCode: { not: null } } })).toBe(4);
  });
});
