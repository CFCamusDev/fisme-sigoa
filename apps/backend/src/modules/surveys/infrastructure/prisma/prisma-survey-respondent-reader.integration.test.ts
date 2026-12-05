import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { PrismaSurveyRepository } from './prisma-survey-repository.js';
import { PrismaSurveyRespondentReader } from './prisma-survey-respondent-reader.js';
import { createSurveyTestProgram } from './survey-integration-fixtures.js';

describe('PrismaSurveyRespondentReader Integration (PostgreSQL real, HU-038, T-038-06)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const reader = new PrismaSurveyRespondentReader(uow);
  const surveyRepo = new PrismaSurveyRepository(uow);

  it('matches only an ACTIVE stakeholder with that DNI in the survey session list', async () => {
    const programId = await createSurveyTestProgram(prisma, 'prog-reader');

    const targetList = await prisma.stakeholderList.create({
      data: {
        id: 'list-target',
        programId,
        type: 'EMPLOYER',
        year: 2026,
        createdBy: 'user-1',
      },
    });
    const otherList = await prisma.stakeholderList.create({
      data: {
        id: 'list-other',
        programId,
        type: 'GRADUATE',
        year: 2026,
        createdBy: 'user-1',
      },
    });

    await prisma.stakeholder.createMany({
      data: [
        {
          id: 'stk-active',
          kind: 'PERSON',
          fullName: 'Lucía Paredes',
          dni: '12345678',
          position: 'Gerente de TI',
          status: 'ACTIVE',
          createdBy: 'user-1',
        },
        {
          id: 'stk-voided',
          kind: 'PERSON',
          fullName: 'Carlos Anulado',
          dni: '87654321',
          status: 'VOIDED',
          voidReason: 'Registro duplicado en padrón',
          voidedAt: new Date('2026-12-01T10:00:00.000Z'),
          voidedBy: 'user-1',
          createdBy: 'user-1',
        },
        {
          id: 'stk-no-dni',
          kind: 'INSTITUTION',
          fullName: 'Empresa Sin DNI',
          ruc: '20123456789',
          status: 'ACTIVE',
          createdBy: 'user-1',
        },
        {
          id: 'stk-other-list',
          kind: 'PERSON',
          fullName: 'Mateo Otra Lista',
          dni: '11223344',
          status: 'ACTIVE',
          createdBy: 'user-1',
        },
      ],
    });

    await prisma.stakeholderListMember.createMany({
      data: [
        {
          id: 'mem-active',
          listId: targetList.id,
          stakeholderId: 'stk-active',
          fullName: 'Lucía Paredes',
          position: 'Gerente de TI',
          createdBy: 'user-1',
        },
        {
          id: 'mem-voided',
          listId: targetList.id,
          stakeholderId: 'stk-voided',
          fullName: 'Carlos Anulado',
          createdBy: 'user-1',
        },
        {
          id: 'mem-no-dni',
          listId: targetList.id,
          stakeholderId: 'stk-no-dni',
          fullName: 'Empresa Sin DNI',
          createdBy: 'user-1',
        },
        {
          id: 'mem-other',
          listId: otherList.id,
          stakeholderId: 'stk-other-list',
          fullName: 'Mateo Otra Lista',
          createdBy: 'user-1',
        },
      ],
    });

    const session = await prisma.session.create({
      data: {
        id: 'sess-reader',
        stakeholderType: 'EMPLOYER',
        stakeholderListId: targetList.id,
        sessionDate: new Date('2026-12-02T00:00:00.000Z'),
        startTime: '09:00',
        modality: 'IN_PERSON',
        createdBy: 'user-1',
      },
    });

    const survey = await surveyRepo.create({
      id: 'srv-reader',
      sessionId: session.id,
      title: 'Encuesta con padrón',
      status: 'PUBLISHED',
      minParticipation: 3,
      createdBy: 'user-1',
    });

    expect(await reader.findByDni(survey.id, '12345678')).toEqual({
      listMemberId: 'mem-active',
      fullName: 'Lucía Paredes',
      position: 'Gerente de TI',
    });

    expect(await reader.findByDni(survey.id, '87654321')).toBeNull();
    expect(await reader.findByDni(survey.id, '11223344')).toBeNull();
    expect(await reader.findByDni(survey.id, '99999999')).toBeNull();
  }, 5_000);

  it('matches an active employer by its representative dni and ignores voided institutions', async () => {
    const programId = await createSurveyTestProgram(prisma, 'prog-reader-rep');

    const employerList = await prisma.stakeholderList.create({
      data: {
        id: 'list-emp-rep',
        programId,
        type: 'EMPLOYER',
        year: 2027,
        createdBy: 'user-1',
      },
    });

    await prisma.stakeholder.createMany({
      data: [
        {
          id: 'stk-emp-active',
          kind: 'INSTITUTION',
          fullName: 'Tech Amazonas SAC',
          ruc: '20123456781',
          position: 'Gerencia TI',
          status: 'ACTIVE',
          createdBy: 'user-1',
        },
        {
          id: 'stk-emp-voided',
          kind: 'INSTITUTION',
          fullName: 'Empresa Anulada SAC',
          ruc: '20123456782',
          status: 'VOIDED',
          voidReason: 'Empresa dada de baja en el padrón',
          voidedAt: new Date('2026-12-01T10:00:00.000Z'),
          voidedBy: 'user-1',
          createdBy: 'user-1',
        },
      ],
    });

    await prisma.stakeholderListMember.createMany({
      data: [
        {
          id: 'mem-emp-active',
          listId: employerList.id,
          stakeholderId: 'stk-emp-active',
          fullName: 'Tech Amazonas SAC',
          institution: 'Tech Amazonas SAC',
          representative: 'Carlos Mendoza',
          representativeDni: '70000021',
          position: 'Gerencia TI',
          createdBy: 'user-1',
        },
        {
          id: 'mem-emp-voided',
          listId: employerList.id,
          stakeholderId: 'stk-emp-voided',
          fullName: 'Empresa Anulada SAC',
          institution: 'Empresa Anulada SAC',
          representative: 'Jorge Ruiz',
          representativeDni: '70000022',
          createdBy: 'user-1',
        },
      ],
    });

    const session = await prisma.session.create({
      data: {
        id: 'sess-reader-rep',
        stakeholderType: 'EMPLOYER',
        stakeholderListId: employerList.id,
        sessionDate: new Date('2026-12-02T00:00:00.000Z'),
        startTime: '09:00',
        modality: 'IN_PERSON',
        createdBy: 'user-1',
      },
    });

    const survey = await surveyRepo.create({
      id: 'srv-reader-rep',
      sessionId: session.id,
      title: 'Encuesta Empleadores',
      status: 'PUBLISHED',
      minParticipation: 3,
      createdBy: 'user-1',
    });

    expect(await reader.findByDni(survey.id, '70000021')).toEqual({
      listMemberId: 'mem-emp-active',
      fullName: 'Tech Amazonas SAC',
      position: 'Gerencia TI',
    });

    expect(await reader.findByDni(survey.id, '70000022')).toBeNull();
  }, 5_000);
});
