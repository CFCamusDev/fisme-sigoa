import { createHash } from 'node:crypto';
import type { PrismaClient } from '../../../../shared/prisma/generated/client.js';
import {
  createSurveyTestCatalogAndExecution,
  createSurveyTestProgram,
  createSurveyTestScale,
} from '../prisma/survey-integration-fixtures.js';

export function hashPublicTestToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export interface SeededPublicSurvey {
  readonly surveyId: string;
  readonly sessionId: string;
  readonly listId: string;
  readonly member1Id: string;
  readonly member2Id: string;
  readonly dni1: string;
  readonly dni2: string;
  readonly oeQuestionId: string;
  readonly openQuestionId: string;
  readonly level1Id: string;
  readonly level4Id: string;
  readonly otherScaleLevelId: string;
  readonly invitationToken: string;
  readonly invitationId: string;
  readonly sessionLinkToken: string;
}

let fixtureSeq = 0;

export async function seedPublicSurveyFixture(
  prisma: PrismaClient,
  options: {
    suffix?: string;
    surveyStatus?: 'DRAFT' | 'PUBLISHED' | 'CLOSED';
    minParticipation?: number;
    invitationStatus?: 'PENDING' | 'SENT' | 'ANSWERED' | 'EXPIRED' | 'REVOKED';
    invitationExpiresAt?: Date;
    sessionLinkActive?: boolean;
    dni1?: string;
    dni2?: string;
  } = {},
): Promise<SeededPublicSurvey> {
  fixtureSeq += 1;
  const suffix = options.suffix ?? `pub-${fixtureSeq}`;
  const dni1 = options.dni1 ?? String(10_000_000 + fixtureSeq * 2);
  const dni2 = options.dni2 ?? String(10_000_001 + fixtureSeq * 2);
  const startTime = `${String(8 + (fixtureSeq % 12)).padStart(2, '0')}:${String((fixtureSeq * 7) % 60).padStart(2, '0')}`;
  const programId = await createSurveyTestProgram(prisma, `prog-${suffix}`);
  const { catalogVersionId, executionId, templateVersionId, objectiveId } =
    await createSurveyTestCatalogAndExecution(prisma, {
      programId,
      catalogVersionId: `cat-${suffix}`,
      catalogNumber: fixtureSeq,
      executionId: `exec-${suffix}`,
      templateId: `tpl-${suffix}`,
      templateCode: `ENC-${suffix.toUpperCase()}`,
      templateVersionId: `tplv-${suffix}`,
    });

  const normalizedCodeSuffix = suffix.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  const scaleId = await createSurveyTestScale(prisma, {
    id: `scale-${suffix}`,
    code: `EVIDENCE_${normalizedCodeSuffix}`,
    name: `Escala ${suffix}`,
  });
  const otherScaleId = await createSurveyTestScale(prisma, {
    id: `scale-other-${suffix}`,
    code: `OTHER_${normalizedCodeSuffix}`,
    name: `Otra escala ${suffix}`,
  });

  const level1Id = `lvl-1-${suffix}`;
  const level4Id = `lvl-4-${suffix}`;
  const otherScaleLevelId = `lvl-other-${suffix}`;
  await prisma.scaleLevel.createMany({
    data: [
      { id: level1Id, scaleId, order: 1, label: 'Bajo', value: 1 },
      { id: level4Id, scaleId, order: 2, label: 'Alto', value: 4 },
      { id: otherScaleLevelId, scaleId: otherScaleId, order: 1, label: 'Otro', value: 1 },
    ],
  });

  const list = await prisma.stakeholderList.create({
    data: {
      id: `list-${suffix}`,
      programId,
      type: 'EMPLOYER',
      year: 2026,
      createdBy: 'user-1',
    },
  });

  await prisma.stakeholder.createMany({
    data: [
      {
        id: `stk-1-${suffix}`,
        kind: 'PERSON',
        fullName: 'Lucía Paredes',
        dni: dni1,
        email: 'lucia@example.com',
        position: 'Gerente de TI',
        status: 'ACTIVE',
        createdBy: 'user-1',
      },
      {
        id: `stk-2-${suffix}`,
        kind: 'PERSON',
        fullName: 'Mateo Quispe',
        dni: dni2,
        email: 'mateo@example.com',
        position: 'Arquitecto',
        status: 'ACTIVE',
        createdBy: 'user-1',
      },
    ],
  });

  const member1Id = `mem-1-${suffix}`;
  const member2Id = `mem-2-${suffix}`;
  await prisma.stakeholderListMember.createMany({
    data: [
      {
        id: member1Id,
        listId: list.id,
        stakeholderId: `stk-1-${suffix}`,
        fullName: 'Lucía Paredes',
        email: 'lucia@example.com',
        position: 'Gerente de TI',
        createdBy: 'user-1',
      },
      {
        id: member2Id,
        listId: list.id,
        stakeholderId: `stk-2-${suffix}`,
        fullName: 'Mateo Quispe',
        email: 'mateo@example.com',
        position: 'Arquitecto',
        createdBy: 'user-1',
      },
    ],
  });

  const session = await prisma.session.create({
    data: {
      id: `sess-${suffix}`,
      stakeholderType: 'EMPLOYER',
      stakeholderListId: list.id,
      sessionDate: new Date('2026-12-02T00:00:00.000Z'),
      startTime,
      modality: 'IN_PERSON',
      createdBy: 'user-1',
    },
  });

  const surveyStatus = options.surveyStatus ?? 'PUBLISHED';
  const survey = await prisma.survey.create({
    data: {
      id: `srv-${suffix}`,
      sessionId: session.id,
      title: `Encuesta pública ${suffix}`,
      status: surveyStatus,
      minParticipation: options.minParticipation ?? 3,
      publishedAt: surveyStatus !== 'DRAFT' ? new Date('2026-12-01T10:00:00.000Z') : null,
      publishedBy: surveyStatus !== 'DRAFT' ? 'user-1' : null,
      closedAt: surveyStatus === 'CLOSED' ? new Date('2026-12-02T09:00:00.000Z') : null,
      closedBy: surveyStatus === 'CLOSED' ? 'user-1' : null,
      createdBy: 'user-1',
    },
  });

  const secResp = await prisma.surveySection.create({
    data: {
      id: `sec-resp-${suffix}`,
      surveyId: survey.id,
      kind: 'RESPONDENT',
      title: 'Datos del participante',
      order: 1,
      createdBy: 'user-1',
    },
  });
  const secProc = await prisma.surveySection.create({
    data: {
      id: `sec-proc-${suffix}`,
      surveyId: survey.id,
      kind: 'PROCESS',
      title: 'Objetivos Educacionales',
      order: 2,
      processExecutionId: executionId,
      processType: 'P623',
      templateVersionId,
      catalogVersionId,
      createdBy: 'user-1',
    },
  });
  const secOpen = await prisma.surveySection.create({
    data: {
      id: `sec-open-${suffix}`,
      surveyId: survey.id,
      kind: 'OPEN',
      title: 'Comentarios',
      order: 3,
      createdBy: 'user-1',
    },
  });

  const oeQuestionId = `q-oe-${suffix}`;
  const openQuestionId = `q-open-${suffix}`;
  await prisma.surveyQuestion.createMany({
    data: [
      {
        id: `q-name-${suffix}`,
        sectionId: secResp.id,
        type: 'RESPONDENT_NAME',
        text: 'Nombres y apellidos',
        required: true,
        order: 1,
        createdBy: 'user-1',
      },
      {
        id: `q-dni-${suffix}`,
        sectionId: secResp.id,
        type: 'RESPONDENT_DNI',
        text: 'DNI',
        required: true,
        order: 2,
        createdBy: 'user-1',
      },
      {
        id: `q-pos-${suffix}`,
        sectionId: secResp.id,
        type: 'RESPONDENT_POSITION',
        text: 'Cargo',
        required: true,
        order: 3,
        createdBy: 'user-1',
      },
      {
        id: `q-decl-${suffix}`,
        sectionId: secResp.id,
        type: 'DECLARATION',
        text: 'Acepto participar voluntariamente',
        required: true,
        order: 4,
        createdBy: 'user-1',
      },
      {
        id: oeQuestionId,
        sectionId: secProc.id,
        type: 'OE',
        educationalObjectiveId: objectiveId,
        text: 'Evalúe el objetivo educacional 1',
        scaleId,
        required: true,
        order: 1,
        createdBy: 'user-1',
      },
      {
        id: openQuestionId,
        sectionId: secOpen.id,
        type: 'OPEN',
        text: 'Comentarios adicionales',
        required: false,
        order: 1,
        createdBy: 'user-1',
      },
    ],
  });

  const invitationToken = `inv-token-${suffix}-0123456789abcdef0123456789`;
  const invitationId = `inv-${suffix}`;
  await prisma.invitation.create({
    data: {
      id: invitationId,
      surveyId: survey.id,
      listMemberId: member1Id,
      tokenHash: hashPublicTestToken(invitationToken),
      status: options.invitationStatus ?? 'SENT',
      expiresAt: options.invitationExpiresAt ?? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      sentAt: new Date('2026-12-01T12:00:00.000Z'),
      sendCount: 1,
      answeredAt: options.invitationStatus === 'ANSWERED' ? new Date() : null,
      revokedAt: options.invitationStatus === 'REVOKED' ? new Date() : null,
      createdBy: 'user-1',
    },
  });

  const sessionLinkToken = `ses-token-${suffix}-0123456789abcdef0123456789`;
  if (options.sessionLinkActive !== false) {
    await prisma.surveySessionLink.create({
      data: {
        id: `slink-${suffix}`,
        surveyId: survey.id,
        tokenHash: hashPublicTestToken(sessionLinkToken),
        enabledAt: new Date('2026-12-01T12:00:00.000Z'),
        enabledBy: 'user-1',
      },
    });
  }

  return {
    surveyId: survey.id,
    sessionId: session.id,
    listId: list.id,
    member1Id,
    member2Id,
    dni1,
    dni2,
    oeQuestionId,
    openQuestionId,
    level1Id,
    level4Id,
    otherScaleLevelId,
    invitationToken,
    invitationId,
    sessionLinkToken,
  };
}
