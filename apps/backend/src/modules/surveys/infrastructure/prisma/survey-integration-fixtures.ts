import type {
  Prisma,
  PrismaClient,
  ProcessType,
} from '../../../../shared/prisma/generated/client.js';

type SurveyTestDb = PrismaClient | Prisma.TransactionClient;

export async function createSurveyTestProgram(
  prisma: SurveyTestDb,
  id = 'prog-1',
): Promise<string> {
  await prisma.program.upsert({
    where: { id },
    update: {},
    create: {
      id,
      code: id === 'prog-1' ? 'EPIS' : `EPIS-${id}`,
      name: 'Ingeniería de Sistemas',
      faculty: 'FISME',
    },
  });
  return id;
}

export async function createSurveyTestSession(
  prisma: SurveyTestDb,
  options: { id?: string; startTime?: string } = {},
): Promise<string> {
  const id = options.id ?? 'sess-1';
  const startTime = options.startTime ?? '10:00';
  await prisma.session.create({
    data: {
      id,
      stakeholderType: 'EMPLOYER',
      sessionDate: new Date('2026-11-25T00:00:00.000Z'),
      startTime,
      modality: 'IN_PERSON',
      createdBy: 'user-1',
    },
  });
  return id;
}

export async function createSurveyTestCatalogAndExecution(
  prisma: SurveyTestDb,
  options: {
    programId?: string;
    catalogVersionId?: string;
    catalogNumber?: number;
    executionId?: string;
    processType?: ProcessType;
    templateId?: string;
    templateCode?: string;
    templateVersionId?: string;
  } = {},
): Promise<{
  programId: string;
  catalogVersionId: string;
  executionId: string;
  templateVersionId: string;
  objectiveId: string;
  attributeId: string;
}> {
  const programId = await createSurveyTestProgram(prisma, options.programId ?? 'prog-1');
  const catalogVersionId = options.catalogVersionId ?? 'cat-ver-1';
  const executionId = options.executionId ?? 'exec-1';
  const templateId = options.templateId ?? 'tpl-1';
  const templateVersionId = options.templateVersionId ?? 'tpl-ver-1';

  await prisma.catalogVersion.upsert({
    where: { id: catalogVersionId },
    update: {},
    create: {
      id: catalogVersionId,
      programId,
      number: options.catalogNumber ?? 1,
      status: 'APPROVED',
      createdBy: 'user-1',
    },
  });

  const objectiveId = `oe-${catalogVersionId}`;
  await prisma.educationalObjective.upsert({
    where: { id: objectiveId },
    update: {},
    create: {
      id: objectiveId,
      versionId: catalogVersionId,
      code: 'OEP1',
      statement: 'Enunciado oficial del objetivo educacional',
      order: 1,
      createdBy: 'user-1',
    },
  });

  const attributeId = `ag-${catalogVersionId}`;
  await prisma.graduateAttribute.upsert({
    where: { id: attributeId },
    update: {},
    create: {
      id: attributeId,
      versionId: catalogVersionId,
      code: 'AG-C01',
      name: 'Atributo 1',
      statement: 'Enunciado oficial del atributo del graduado',
      order: 1,
      createdBy: 'user-1',
    },
  });

  await prisma.processExecution.upsert({
    where: { id: executionId },
    update: {},
    create: {
      id: executionId,
      programId,
      type: options.processType ?? 'P623',
      name: 'Medición indirecta AG 2026',
      year: 2026,
      catalogVersionId,
      status: 'IN_PROGRESS',
      createdBy: 'user-1',
    },
  });

  await prisma.template.upsert({
    where: { id: templateId },
    update: {},
    create: {
      id: templateId,
      code: options.templateCode ?? 'ENC-A10',
      name: 'Encuesta Anexo 10',
      type: 'SURVEY',
    },
  });

  await prisma.templateVersion.upsert({
    where: { id: templateVersionId },
    update: {},
    create: {
      id: templateVersionId,
      templateId,
      number: 1,
      status: 'PUBLISHED',
      content: '{}',
      publishedAt: new Date('2026-11-30T00:00:00.000Z'),
      publishedBy: 'user-1',
      createdBy: 'user-1',
    },
  });

  return {
    programId,
    catalogVersionId,
    executionId,
    templateVersionId,
    objectiveId,
    attributeId,
  };
}

export async function createSurveyTestScale(
  prisma: SurveyTestDb,
  options: { id?: string; code?: string; name?: string } = {},
): Promise<string> {
  const id = options.id ?? 'scale-1';
  await prisma.responseScale.upsert({
    where: { id },
    update: {},
    create: {
      id,
      code: options.code ?? 'EVIDENCE_4',
      name: options.name ?? 'Escala de evidencia',
      type: 'EVIDENCE',
      createdBy: 'user-1',
    },
  });
  return id;
}
