import { registerImprovementActionResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import {
  createImprovementScenario,
  createScenarioMinutes,
  type ImprovementScenario,
} from '../../../../test/factories/improvement-actions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('POST /improvement-actions (PostgreSQL real, HU-064, T-064-16)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-improvement-register-http',
  });
  const emailSender = new InMemoryEmailSender();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(unitOfWork);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        env,
        unitOfWork,
        auditLogger: auditServices.auditLogger,
        dbProvider: unitOfWork,
        emailSender,
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const register = (token: string, body: unknown) =>
    request(app)
      .post('/improvement-actions')
      .set('Authorization', `Bearer ${token}`)
      .send(body as object);

  function validBody(scenario: ImprovementScenario, overrides: Record<string, unknown> = {}) {
    return {
      sourceType: 'ATTRIBUTE_RESULT',
      attributeResultId: scenario.attributeResultId,
      name: 'Reforzar bases de datos',
      description: 'Actualizar el sílabo y las prácticas',
      attributeIds: scenario.attributeIds.slice(0, 2),
      objectiveIds: scenario.objectiveIds.slice(0, 1),
      deadline: '2099-06-30',
      resources: 'Laboratorio y horas docentes',
      goals: 'Subir el logro al 70 %',
      responsibleMemberId: scenario.memberId,
      ...overrides,
    };
  }

  it('registers the action with its automatic code, links and audit (CA1, CA2)', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const year = new Date().getUTCFullYear();

    const first = await register(president.token, validBody(scenario));
    const second = await register(president.token, validBody(scenario, { name: 'Segunda acción' }));

    expect(first.status).toBe(201);
    const dto = registerImprovementActionResponseSchema.parse(first.body);
    expect(dto).toMatchObject({
      code: `AM-${scenario.programCode}-01/${year}`,
      status: 'IDENTIFIED',
      sourceType: 'ATTRIBUTE_RESULT',
      attributeResultId: scenario.attributeResultId,
      minutesId: null,
      deadline: '2099-06-30',
      resources: 'Laboratorio y horas docentes',
      goals: 'Subir el logro al 70 %',
      responsibleMemberId: scenario.memberId,
    });
    expect([...dto.attributeIds].sort()).toEqual([...scenario.attributeIds.slice(0, 2)].sort());
    expect(dto.objectiveIds).toEqual(scenario.objectiveIds.slice(0, 1));
    expect(registerImprovementActionResponseSchema.parse(second.body).code).toBe(
      `AM-${scenario.programCode}-02/${year}`,
    );
    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'ImprovementAction', entityId: dto.id },
    });
    expect(audit).toMatchObject({ action: 'CREATE', actor: president.user.id, before: null });
    expect(audit?.after).toMatchObject({ code: dto.code });
  }, 5_000);

  it('registers an action that comes from minutes and leaves the result id empty', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const minutesId = await createScenarioMinutes(prisma, scenario);
    const { attributeResultId: _unused, ...rest } = validBody(scenario);

    const response = await register(president.token, {
      ...rest,
      sourceType: 'MINUTES',
      minutesId,
    });

    expect(response.status).toBe(201);
    expect(registerImprovementActionResponseSchema.parse(response.body)).toMatchObject({
      sourceType: 'MINUTES',
      minutesId,
      attributeResultId: null,
    });
  }, 5_000);

  it.each([
    ['without attributes', { attributeIds: [] }],
    ['without objectives', { objectiveIds: [] }],
    ['with a client-sent code', { code: 'AM-EPIS-99/2027' }],
    ['with an impossible date', { deadline: '2099-02-30' }],
    ['with a name over the limit', { name: 'x'.repeat(201) }],
    [
      'with more attributes than the catalog has',
      {
        attributeIds: Array.from({ length: 13 }, (_, index) => `ag-${index}`),
      },
    ],
    ['with a blank goal', { goals: '   ' }],
    ['with a deadline in the past', { deadline: '2000-01-01' }],
  ])(
    'answers 400 and stores nothing for a request %s',
    async (_label, override) => {
      const president = await createActor(['COMMITTEE_PRESIDENT']);
      const scenario = await createImprovementScenario(prisma);

      const response = await register(president.token, validBody(scenario, override));

      expect(response.status).toBe(400);
      expect(await prisma.improvementAction.count()).toBe(0);
      expect(await prisma.improvementActionSequence.count()).toBe(0);
    },
    5_000,
  );

  it('answers 400 and consumes no correlative for a repeated attribute', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const [attributeId] = scenario.attributeIds;

    const response = await register(
      president.token,
      validBody(scenario, { attributeIds: [attributeId, attributeId] }),
    );

    expect(response.status).toBe(400);
    expect(await prisma.improvementAction.count()).toBe(0);
    expect(await prisma.improvementActionSequence.count()).toBe(0);
  }, 5_000);

  it('answers 400 when the source id does not match its type', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);

    const response = await register(
      president.token,
      validBody(scenario, { sourceType: 'MINUTES' }),
    );

    expect(response.status).toBe(400);
  }, 5_000);

  it.each([
    ['the origin does not exist', (_s: ImprovementScenario) => ({ attributeResultId: 'missing' })],
    ['an attribute is unknown', (_s: ImprovementScenario) => ({ attributeIds: ['missing'] })],
    ['an objective is unknown', (_s: ImprovementScenario) => ({ objectiveIds: ['missing'] })],
    [
      'the responsible is unknown',
      (_s: ImprovementScenario) => ({ responsibleMemberId: 'missing' }),
    ],
  ])(
    'answers 404 and consumes no correlative when %s',
    async (_label, override) => {
      const president = await createActor(['COMMITTEE_PRESIDENT']);
      const scenario = await createImprovementScenario(prisma);

      const response = await register(president.token, validBody(scenario, override(scenario)));

      expect(response.status).toBe(404);
      expect(await prisma.improvementAction.count()).toBe(0);
      expect(await prisma.improvementActionSequence.count()).toBe(0);
      expect(await prisma.auditLog.count({ where: { entity: 'ImprovementAction' } })).toBe(0);
    },
    5_000,
  );

  it('rejects attributes and responsible that belong to another program', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const other = await createImprovementScenario(prisma);

    const foreignAttribute = await register(
      president.token,
      validBody(scenario, { attributeIds: other.attributeIds.slice(0, 1) }),
    );
    const foreignResponsible = await register(
      president.token,
      validBody(scenario, { responsibleMemberId: other.memberId }),
    );

    expect(foreignAttribute.status).toBe(404);
    expect(foreignResponsible.status).toBe(404);
  }, 5_000);

  it('answers 401 without a token', async () => {
    const response = await request(app).post('/improvement-actions').send({});

    expect(response.status).toBe(401);
  }, 5_000);

  it.each([
    ['an actor with no roles', [] as string[]],
    ['a view-only administrator', ['ADMINISTRATOR']],
  ])(
    'answers 403 and audits the denial for %s',
    async (_label, roles) => {
      const actor = await createActor(roles);
      const scenario = await createImprovementScenario(prisma);

      await expectForbiddenWithoutPermission({
        app,
        prisma,
        method: 'post',
        path: '/improvement-actions',
        authHeader: actor.authHeader,
        actorId: actor.user.id,
        expectedPermission: 'accion_mejora.editar',
        body: validBody(scenario),
      });

      expect(await prisma.improvementAction.count()).toBe(0);
    },
    5_000,
  );
});
