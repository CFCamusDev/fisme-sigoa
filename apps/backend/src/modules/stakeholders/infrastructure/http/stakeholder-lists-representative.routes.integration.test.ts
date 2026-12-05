import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { stakeholderListMemberDtoSchema } from '@sigoa/shared';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import {
  createStakeholderListMemberRow,
  createStakeholderListRow,
} from '../../../../test/factories/stakeholder-lists.js';
import { createStakeholderRow } from '../../../../test/factories/stakeholders.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('PATCH /stakeholder-lists/:id/members/:memberId/representative (PostgreSQL real, HU-091, T-091-16)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-stakeholder-lists-rep',
  });

  const emailSender = new InMemoryEmailSender();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        unitOfWork: uow,
        auditLogger: auditServices.auditLogger,
        dbProvider: uow,
        env,
        emailSender,
      });
    },
  });

  beforeEach(async () => {
    emailSender.clear();
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const patchRepresentative = (listId: string, memberId: string, token: string) =>
    request(app)
      .patch(`/stakeholder-lists/${listId}/members/${memberId}/representative`)
      .set('Authorization', `Bearer ${token}`);

  it('updates representative and dni, masks audit dni, and returns 200', async () => {
    const listId = await createStakeholderListRow(prisma, { type: 'EMPLOYER', year: 2027 });
    const stakeholderId = await createStakeholderRow(prisma, { kind: 'INSTITUTION' });
    const memberId = await createStakeholderListMemberRow(prisma, {
      listId,
      stakeholderId,
      fullName: 'Tech Amazonas SAC',
      representative: 'Carlos Mendoza',
      representativeDni: null,
    });
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await patchRepresentative(listId, memberId, actor.token).send({
      representative: '  María Paredes  ',
      representativeDni: '70000078',
    });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const dto = stakeholderListMemberDtoSchema.parse(response.body);
    expect(dto.representative).toBe('María Paredes');
    expect(dto.missingRepresentativeDni).toBe(false);

    const auditRow = await prisma.auditLog.findFirst({
      where: { entity: 'StakeholderListMember', entityId: memberId, action: 'UPDATE' },
    });
    expect(auditRow).not.toBeNull();
    expect(JSON.stringify(auditRow?.after)).not.toContain('70000078');
    expect((auditRow?.after as Record<string, unknown>).representativeDniMasked).toBe('******78');
  }, 5_000);

  it('enforces 403, 404 (missing list or foreign member), 400 (validation & non-employer), and 409 (duplicate dni)', async () => {
    const listId = await createStakeholderListRow(prisma, { type: 'EMPLOYER', year: 2027 });
    const otherListId = await createStakeholderListRow(prisma, { type: 'EMPLOYER', year: 2028 });
    const teacherListId = await createStakeholderListRow(prisma, { type: 'TEACHER', year: 2027 });

    const s1 = await createStakeholderRow(prisma, { kind: 'INSTITUTION', ruc: '20111111111' });
    const s2 = await createStakeholderRow(prisma, { kind: 'INSTITUTION', ruc: '20222222222' });
    const sTeacher = await createStakeholderRow(prisma, { kind: 'PERSON', dni: '45678912' });

    const m1 = await createStakeholderListMemberRow(prisma, {
      listId,
      stakeholderId: s1,
      representative: 'Rep Uno',
      representativeDni: '70000001',
    });
    const m2 = await createStakeholderListMemberRow(prisma, {
      listId,
      stakeholderId: s2,
      representative: 'Rep Dos',
      representativeDni: null,
    });
    const mForeign = await createStakeholderListMemberRow(prisma, {
      listId: otherListId,
      stakeholderId: s1,
      representative: 'Rep Otro',
      representativeDni: null,
    });
    const mTeacher = await createStakeholderListMemberRow(prisma, {
      listId: teacherListId,
      stakeholderId: sTeacher,
    });

    const teacherActor = await createActor(['TEACHER']);
    const committeeActor = await createActor(['COMMITTEE_MEMBER']);

    // 403 sin permiso
    expect(
      (
        await patchRepresentative(listId, m2, teacherActor.token).send({
          representative: 'María Paredes',
          representativeDni: '70000002',
        })
      ).status,
    ).toBe(403);

    // 404 lista inexistente o miembro de otra lista
    expect(
      (
        await patchRepresentative('missing-list', m2, committeeActor.token).send({
          representative: 'María Paredes',
          representativeDni: '70000002',
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await patchRepresentative(listId, mForeign, committeeActor.token).send({
          representative: 'María Paredes',
          representativeDni: '70000002',
        })
      ).status,
    ).toBe(404);

    // 400 lista no EMPLOYER y entradas hostiles
    expect(
      (
        await patchRepresentative(teacherListId, mTeacher, committeeActor.token).send({
          representative: 'María Paredes',
          representativeDni: '70000002',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await patchRepresentative(listId, m2, committeeActor.token).send({
          representative: 'a'.repeat(151),
          representativeDni: '70000002',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await patchRepresentative(listId, m2, committeeActor.token).send({
          representative: 'María Paredes',
          representativeDni: '1234567',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await patchRepresentative(listId, m2, committeeActor.token).send({
          representative: 'María Paredes',
          representativeDni: '70000002',
          extra: true,
        })
      ).status,
    ).toBe(400);

    // 409 duplicado con path = representativeDni
    const dupRes = await patchRepresentative(listId, m2, committeeActor.token).send({
      representative: 'María Paredes',
      representativeDni: '70000001',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.details?.[0]?.path).toBe('representativeDni');
    expect(m1).toBeTruthy();
  }, 5_000);

  it('lets exactly one of two concurrent patches claim the same representative dni', async () => {
    const actor = await createActor(['COMMITTEE_MEMBER']);

    for (let round = 0; round < 5; round += 1) {
      const listId = await createStakeholderListRow(prisma, {
        type: 'EMPLOYER',
        year: 2040 + round,
      });
      const s1 = await createStakeholderRow(prisma, {
        kind: 'INSTITUTION',
        ruc: `2050000001${round}`,
      });
      const s2 = await createStakeholderRow(prisma, {
        kind: 'INSTITUTION',
        ruc: `2060000001${round}`,
      });
      const m1 = await createStakeholderListMemberRow(prisma, {
        listId,
        stakeholderId: s1,
        representative: 'Rep Uno',
        representativeDni: null,
      });
      const m2 = await createStakeholderListMemberRow(prisma, {
        listId,
        stakeholderId: s2,
        representative: 'Rep Dos',
        representativeDni: null,
      });

      const sharedDni = `7000080${round}`;
      const [res1, res2] = await Promise.all([
        patchRepresentative(listId, m1, actor.token).send({
          representative: 'Rep Uno',
          representativeDni: sharedDni,
        }),
        patchRepresentative(listId, m2, actor.token).send({
          representative: 'Rep Dos',
          representativeDni: sharedDni,
        }),
      ]);

      expect([res1.status, res2.status].sort()).toEqual([200, 409]);
    }
  }, 5_000);
});
