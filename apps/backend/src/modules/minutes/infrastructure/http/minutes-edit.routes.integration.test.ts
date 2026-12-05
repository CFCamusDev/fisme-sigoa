import { minutesDtoSchema, type MinutesDto } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { InMemoryFileStorage } from '../../../../shared/storage/in-memory-file-storage.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization.js';
import { createClosedSurveyRow } from '../../../../test/factories/closed-surveys.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

const ROUNDS = 3;
const EDITORS = 5;

describe('PATCH /minutes/:id (PostgreSQL real, HU-043, RF-043, RNF-009)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-minutes-edit-routes',
  });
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
        emailSender: new InMemoryEmailSender(),
        fileStorage: new InMemoryFileStorage(),
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  async function ensureActaTemplate() {
    const template = await prisma.template.upsert({
      where: { code: 'ACTA' },
      update: {},
      create: { code: 'ACTA', name: 'Acta de sesión', type: 'MINUTES' },
    });
    const published = await prisma.templateVersion.findFirst({
      where: { templateId: template.id, status: 'PUBLISHED' },
    });
    if (!published) {
      await prisma.templateVersion.create({
        data: {
          templateId: template.id,
          number: 1,
          status: 'PUBLISHED',
          content: '<p>Acta</p>',
          publishedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      });
    }
  }

  /** Genera un acta real (POST) y le agrega OE y AG al catálogo vigente de su programa. */
  let startMinute = 0;
  async function createDraftMinutes(token: string) {
    await ensureActaTemplate();
    startMinute += 1;
    // Una sesión por acta: la fecha y hora de inicio no se repiten dentro de la prueba.
    const fixture = await createSessionFixture(prisma, {
      startTime: `09:${String(startMinute).padStart(2, '0')}`,
    });
    await createClosedSurveyRow(prisma, { sessionId: fixture.sessionId });
    const res = await request(app)
      .post(`/sessions/${fixture.sessionId}/minutes`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(res.status).toBe(201);
    const dto = minutesDtoSchema.parse(res.body);
    const row = await prisma.minutes.findUniqueOrThrow({ where: { id: dto.id } });
    const catalog = await prisma.catalogVersion.findFirstOrThrow({
      where: { programId: row.programId, status: 'APPROVED' },
    });
    await prisma.educationalObjective.create({
      data: { versionId: catalog.id, code: 'OEP1', statement: 'Formar profesionales', order: 1 },
    });
    await prisma.graduateAttribute.create({
      data: {
        versionId: catalog.id,
        code: 'AG-C01',
        name: 'Conocimientos de ingeniería',
        statement: 'Aplica conocimientos',
        order: 1,
      },
    });
    return { dto, fixture, programId: row.programId };
  }

  const patch = (token: string, id: string) =>
    request(app).patch(`/minutes/${id}`).set('Authorization', `Bearer ${token}`);

  function bodyFor(dto: MinutesDto, overrides: Record<string, unknown> = {}) {
    return {
      expectedUpdatedAt: dto.updatedAt,
      agenda: ['Revisión de resultados', 'Acuerdos'],
      contributions: [
        { kind: 'OE', code: 'OEP1', text: 'El OE se alinea con el mercado.' },
        { kind: 'AG', code: 'AG-C01', text: 'Reforzar la base matemática.' },
        ...dto.contributions.map((c) => ({ id: c.id, text: `${c.text} (revisado)` })),
      ],
      ...overrides,
    };
  }

  it('saves the agenda and the OE/AG contributions of a draft and audits it (CA1)', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { dto } = await createDraftMinutes(member.token);

    const res = await patch(member.token, dto.id).send(bodyFor(dto));

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const edited = minutesDtoSchema.parse(res.body);
    expect(edited.content.agenda).toEqual([
      { number: 1, item: 'Revisión de resultados' },
      { number: 2, item: 'Acuerdos' },
    ]);
    expect(edited.contributions.map((c) => [c.order, c.kind, c.code])).toEqual([
      [1, 'OE', 'OEP1'],
      [2, 'AG', 'AG-C01'],
      [3, 'OPEN_QUESTION', null],
    ]);
    expect(edited.contributions[0]!.heading).toBe('OEP1 · Formar profesionales');
    expect(edited.contributions[2]!.text).toContain('(revisado)');
    expect(edited.contributionTargets.map((t) => t.code)).toEqual(['OEP1', 'AG-C01']);
    expect(new Date(edited.updatedAt).getTime()).toBeGreaterThan(new Date(dto.updatedAt).getTime());

    // Lo guardado es lo mismo que se consulta; los resultados no cambian (CA2).
    const stored = await prisma.minutesContribution.findMany({ where: { minutesId: dto.id } });
    expect(stored).toHaveLength(3);
    const row = await prisma.minutes.findUniqueOrThrow({ where: { id: dto.id } });
    expect(row.updatedBy).toBe(member.user.id);
    const content = row.content as { results: unknown; attendees: unknown; general: unknown };
    expect(content.results).toEqual(dto.content.results);
    expect(content.attendees).toEqual(dto.content.attendees);
    expect(content.general).toEqual(dto.content.general);
    const audit = await prisma.auditLog.findMany({
      where: { entity: 'Minutes', entityId: dto.id },
      orderBy: { sequence: 'asc' },
    });
    expect(audit.map((entry) => entry.action)).toEqual(['CREATE', 'UPDATE']);
  }, 5_000);

  it('accepts an empty agenda and no OE/AG contributions (incomplete but valid)', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { dto } = await createDraftMinutes(member.token);

    const res = await patch(member.token, dto.id).send(
      bodyFor(dto, {
        agenda: [],
        contributions: dto.contributions.map((c) => ({ id: c.id, text: '' })),
      }),
    );

    expect(res.status).toBe(200);
    expect(minutesDtoSchema.parse(res.body).content.agenda).toEqual([]);
  }, 5_000);

  it('rejects a body that carries results, attendees or unknown fields with 400 (CA2)', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { dto } = await createDraftMinutes(member.token);

    for (const extra of [{ results: [] }, { attendees: [] }, { content: {} }, { foo: 1 }]) {
      const res = await patch(member.token, dto.id).send(bodyFor(dto, extra));
      expect(res.status).toBe(400);
    }
    const row = await prisma.minutes.findUniqueOrThrow({ where: { id: dto.id } });
    expect(row.updatedBy).toBeNull();
  }, 10_000);

  it('rejects out-of-limit and invalid input with 400', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { dto } = await createDraftMinutes(member.token);
    const existing = dto.contributions.map((c) => ({ id: c.id, text: '' }));

    const cases: Record<string, unknown>[] = [
      { agenda: Array.from({ length: 51 }, (_, i) => `Punto ${i}`) },
      { agenda: ['x'.repeat(501)] },
      { agenda: ['   '] },
      { contributions: [{ id: dto.contributions[0]!.id, text: 'x'.repeat(20_001) }] },
      { contributions: [{ kind: 'OPEN_QUESTION', code: 'x', text: '' }, ...existing] },
      { expectedUpdatedAt: 'ayer' },
      { contributions: [{ kind: 'OE', code: 'OEP9', text: '' }, ...existing] },
      { contributions: [] },
      { contributions: [...existing, ...existing] },
      {
        contributions: [
          { kind: 'OE', code: 'OEP1', text: '' },
          { kind: 'OE', code: 'OEP1', text: '' },
          ...existing,
        ],
      },
      { contributions: [{ id: 'otra-acta', text: '' }, ...existing] },
    ];
    for (const overrides of cases) {
      const res = await patch(member.token, dto.id).send(bodyFor(dto, overrides));
      expect(res.status, JSON.stringify(overrides).slice(0, 80)).toBe(400);
    }
    const noQuery = await patch(member.token, dto.id).query({ force: 'true' }).send(bodyFor(dto));
    expect(noQuery.status).toBe(400);
    const longId = await patch(member.token, 'a'.repeat(65)).send(bodyFor(dto));
    expect(longId.status).toBe(400);
  }, 15_000);

  it('returns 401 without a token and 403 without acta.editar', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { dto } = await createDraftMinutes(member.token);
    const teacher = await createActor(['TEACHER']);

    const anonymous = await request(app).patch(`/minutes/${dto.id}`).send(bodyFor(dto));
    const forbidden = await patch(teacher.token, dto.id).send(bodyFor(dto));

    expect(anonymous.status).toBe(401);
    expect(forbidden.status).toBe(403);
    const row = await prisma.minutes.findUniqueOrThrow({ where: { id: dto.id } });
    expect(row.updatedBy).toBeNull();
  }, 5_000);

  it('returns 404 for an unknown minutes', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { dto } = await createDraftMinutes(member.token);

    const res = await patch(member.token, 'no-such-minutes').send(bodyFor(dto));

    expect(res.status).toBe(404);
  }, 5_000);

  it('returns 409 when the minutes is not a draft', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { dto } = await createDraftMinutes(member.token);
    await prisma.minutes.update({ where: { id: dto.id }, data: { status: 'IN_REVIEW' } });
    const current = await prisma.minutes.findUniqueOrThrow({ where: { id: dto.id } });

    const res = await patch(member.token, dto.id).send(
      bodyFor(dto, { expectedUpdatedAt: current.updatedAt.toISOString() }),
    );

    expect(res.status).toBe(409);
    expect(await prisma.auditLog.count({ where: { entity: 'Minutes', action: 'UPDATE' } })).toBe(0);
  }, 5_000);

  it('returns 409 and leaves the minutes intact when its execution is closed', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { dto, fixture } = await createDraftMinutes(member.token);
    await prisma.processExecution.update({
      where: { id: fixture.processExecutionId },
      data: { status: 'CLOSED' },
    });
    const before = await prisma.minutes.findUniqueOrThrow({ where: { id: dto.id } });

    const res = await patch(member.token, dto.id).send(bodyFor(dto));

    expect(res.status).toBe(409);
    const after = await prisma.minutes.findUniqueOrThrow({ where: { id: dto.id } });
    expect(after.updatedAt).toEqual(before.updatedAt);
    expect(after.content).toEqual(before.content);
    expect(await prisma.minutesContribution.count({ where: { minutesId: dto.id } })).toBe(1);
  }, 5_000);

  it('returns 409 when another edit saved first and keeps the winner intact', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { dto } = await createDraftMinutes(member.token);
    const first = await patch(member.token, dto.id).send(bodyFor(dto, { agenda: ['Primero'] }));
    expect(first.status).toBe(200);

    const stale = await patch(member.token, dto.id).send(bodyFor(dto, { agenda: ['Segundo'] }));

    expect(stale.status).toBe(409);
    const row = await prisma.minutes.findUniqueOrThrow({ where: { id: dto.id } });
    expect((row.content as { agenda: { item: string }[] }).agenda[0]!.item).toBe('Primero');
    expect(await prisma.auditLog.count({ where: { entityId: dto.id, action: 'UPDATE' } })).toBe(1);
  }, 5_000);

  it('lets exactly one of N simultaneous edits win, in every round', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    for (let round = 0; round < ROUNDS; round += 1) {
      const { dto } = await createDraftMinutes(member.token);
      const responses = await Promise.all(
        Array.from({ length: EDITORS }, (_, index) =>
          patch(member.token, dto.id).send(
            bodyFor(dto, {
              agenda: [`Editor ${index}`],
              contributions: dto.contributions.map((c) => ({ id: c.id, text: `Editor ${index}` })),
            }),
          ),
        ),
      );

      const statuses = responses.map((res) => res.status).sort();
      expect(statuses).toEqual([200, ...Array.from({ length: EDITORS - 1 }, () => 409)]);
      const winner = responses.find((res) => res.status === 200)!;
      const winnerDto = minutesDtoSchema.parse(winner.body);
      const row = await prisma.minutes.findUniqueOrThrow({ where: { id: dto.id } });
      expect((row.content as { agenda: { item: string }[] }).agenda[0]!.item).toBe(
        winnerDto.content.agenda[0]!.item,
      );
      const stored = await prisma.minutesContribution.findMany({ where: { minutesId: dto.id } });
      expect(stored).toHaveLength(1);
      expect(stored[0]!.text).toBe(winnerDto.contributions[0]!.text);
      expect(await prisma.auditLog.count({ where: { entityId: dto.id, action: 'UPDATE' } })).toBe(
        1,
      );
    }
  }, 20_000);
});
