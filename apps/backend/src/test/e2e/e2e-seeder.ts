import { createHash } from 'node:crypto';
import ExcelJS from 'exceljs';
import { createPrismaClient } from '../../shared/prisma/prisma-client.js';
import { seedAuthorizationFast } from '../factories/authorization-fast.js';
import { seedProgram } from '../../modules/parameters/infrastructure/prisma/seed/program-seed.js';
import { seedParameterDefaults } from '../../modules/parameters/infrastructure/prisma/seed/parameter-seed.js';
import { seedResponseScaleDefaults } from '../../modules/parameters/infrastructure/prisma/seed/response-scale-seed.js';
import { seedCatalogVersionDefaults } from '../../modules/catalog/infrastructure/prisma/seed/catalog-version-seed.js';
import { seedTemplateDefaults } from '../../modules/templates/infrastructure/prisma/seed/template-seed.js';
import { seedInstrumentExamples } from '../../modules/measurement/infrastructure/prisma/seed/seed-instrument-examples.js';
import type { StakeholderListType } from '../../modules/stakeholders/domain/entities/stakeholder-list-enums.js';
import { getStakeholderImportColumns } from '../../modules/stakeholders/domain/policies/stakeholder-import-columns.js';
import { createClosedSurveyRow } from '../factories/closed-surveys.js';
import {
  createImprovementActionFixture,
  createImprovementScenario,
} from '../factories/improvement-actions.js';
import { assertTestDatabase } from '../db/assert-test-database.js';
import { seedE2EUserWithClient, type SeedUserOptions } from './seed-e2e-user.js';

const TEMPLATE_ID = 'e2e-template-1';

export interface SeedStakeholderOptions {
  readonly id?: string;
  readonly kind: 'PERSON' | 'INSTITUTION';
  readonly fullName: string;
  readonly dni?: string | null;
  readonly ruc?: string | null;
  readonly email?: string | null;
  readonly mobile?: string | null;
  readonly position?: string | null;
  readonly institution?: string | null;
  readonly sector?: string | null;
  readonly graduationYear?: number | null;
  readonly cycle?: string | null;
  readonly status?: 'ACTIVE' | 'VOIDED';
}

export interface SeedSurveySessionResult {
  readonly sessionId: string;
  readonly oeExecutionId: string;
  readonly agExecutionId: string;
}

export interface SeedPublicSurveyResult {
  readonly surveyId: string;
  readonly sessionId: string;
  readonly invitationToken: string;
  readonly invitationTokenSecond: string;
  readonly sessionLinkToken: string;
  readonly listedDni: string;
  readonly secondListedDni: string;
  readonly thirdListedDni: string;
  readonly unlistedDni: string;
}

export interface E2ESeeder {
  seedUser(options: SeedUserOptions): Promise<{ id: string; email: string }>;
  resetCatalog(): Promise<void>;
  seedCurrentCatalog(): Promise<void>;
  seedInValidationCatalogVersion(): Promise<void>;
  seedHistoricalCatalog(): Promise<void>;
  resetResolutions(): Promise<void>;
  seedResolution(options: { number: string; status: 'REGISTERED' | 'APPROVED' }): Promise<void>;
  resetTemplates(): Promise<void>;
  seedTemplate(options?: { withDraft?: boolean }): Promise<string>;
  resetStakeholders(): Promise<void>;
  seedStakeholder(options: SeedStakeholderOptions): Promise<string>;
  buildStakeholderImportFile(options: {
    listType: StakeholderListType;
    rows: ReadonlyArray<ReadonlyArray<string | number | null>>;
  }): Promise<string>;
  countUsersBySurname(firstSurname: string): Promise<number>;
  seedSurveySession(): Promise<SeedSurveySessionResult>;
  /** `withCommittee: false` deja la sesión sin Comité de Calidad vigente (HU-092). */
  seedMinutesSession(options?: { withCommittee?: boolean }): Promise<SeedSurveySessionResult>;
  seedPublicSurvey(options?: { institutions?: boolean }): Promise<SeedPublicSurveyResult>;
  seedInstrumentCourse(options: { teacherEmail: string }): Promise<{
    readonly offeringId: string;
    readonly courseName: string;
    readonly semesterCode: string;
  }>;
  seedMeasurementCourse(options: { teacherEmail: string }): Promise<{
    readonly offeringId: string;
    readonly instrumentId: string;
    readonly instrumentTitle: string;
    readonly studentOneName: string;
    readonly studentTwoName: string;
    readonly achievedLevelId: string;
  }>;
  resetImprovementPlans(): Promise<void>;
  seedImprovementActions(): Promise<{
    readonly actionIds: readonly string[];
    readonly actionCodes: readonly string[];
  }>;
  close(): Promise<void>;
}

/**
 * Abre un único cliente Prisma sobre la base de pruebas del worker y expone las operaciones de
 * siembra y limpieza para ejecutarlas en el proceso de Playwright sin lanzar subprocesos.
 */
export function createE2ESeeder(databaseUrl: string): E2ESeeder {
  const safeUrl = assertTestDatabase(databaseUrl);
  const { prisma, disconnect } = createPrismaClient(safeUrl);

  let authorizationPromise: Promise<void> | null = null;
  function ensureAuthorization(): Promise<void> {
    if (!authorizationPromise) {
      authorizationPromise = (async () => {
        await seedAuthorizationFast(prisma);
        await seedProgram(prisma);
      })().catch((err) => {
        authorizationPromise = null;
        throw err;
      });
    }
    return authorizationPromise;
  }

  async function clearMinutesAndEvidences(): Promise<void> {
    await prisma.minutesEvidence.deleteMany();
    await prisma.evidence.deleteMany();
    await prisma.minutesContribution.deleteMany();
    await prisma.minutes.deleteMany();
    await prisma.storedFile.deleteMany({
      where: { resolution: null, evidence: null, minutes: null },
    });
  }

  return {
    seedUser(options) {
      return seedE2EUserWithClient(prisma, options, ensureAuthorization);
    },

    async resetCatalog() {
      await clearMinutesAndEvidences();
      await this.resetImprovementPlans();
      await prisma.attributeResult.deleteMany();
      await prisma.indicatorResult.deleteMany();
      await prisma.criterionScore.deleteMany();
      await prisma.studentRecord.deleteMany();
      await prisma.courseMeasurement.deleteMany();
      await prisma.indicatorCriterion.deleteMany();
      await prisma.indicator.deleteMany();
      await prisma.criterionLevel.deleteMany();
      await prisma.instrumentCriterion.deleteMany();
      await prisma.instrument.deleteMany();
      await prisma.alignmentMark.deleteMany();
      await prisma.alignmentMatrix.deleteMany();
      await prisma.surveyResult.deleteMany();
      await prisma.responseItem.deleteMany();
      await prisma.surveyResponse.deleteMany();
      await prisma.invitation.deleteMany();
      await prisma.surveySessionLink.deleteMany();
      await prisma.surveyQuestion.deleteMany();
      await prisma.surveySection.deleteMany();
      await prisma.survey.deleteMany();
      await prisma.sessionExecution.deleteMany();
      await prisma.attendee.deleteMany();
      await prisma.session.deleteMany();
      await prisma.scheduleActivity.deleteMany();
      await prisma.processExecution.deleteMany();
      await prisma.resolution.deleteMany();
      await prisma.storedFile.deleteMany({ where: { publicId: { startsWith: 'resolutions/' } } });
      await prisma.educationalObjective.deleteMany();
      await prisma.graduateAttribute.deleteMany();
      await prisma.catalogVersion.deleteMany({ where: { basedOnVersionId: { not: null } } });
      await prisma.catalogVersion.deleteMany();
    },

    async seedCurrentCatalog() {
      await seedCatalogVersionDefaults(prisma);
    },

    async seedInValidationCatalogVersion() {
      const program = await prisma.program.findFirstOrThrow({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      const current = await prisma.catalogVersion.findFirstOrThrow({
        where: { programId: program.id, status: 'APPROVED' },
      });
      await prisma.catalogVersion.create({
        data: {
          programId: program.id,
          number: 2,
          status: 'IN_VALIDATION',
          basedOnVersionId: current.id,
          createdBy: 'SEED',
          updatedBy: 'SEED',
        },
      });
    },

    async seedHistoricalCatalog() {
      const program = await prisma.program.findFirstOrThrow({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      const v1 = await prisma.catalogVersion.findFirstOrThrow({
        where: { programId: program.id, status: 'APPROVED' },
        include: { objectives: true, attributes: true },
      });
      await prisma.catalogVersion.update({
        where: { id: v1.id },
        data: { status: 'HISTORICAL' },
      });
      const v2 = await prisma.catalogVersion.create({
        data: {
          programId: program.id,
          number: 2,
          status: 'APPROVED',
          basedOnVersionId: v1.id,
          createdBy: 'SEED',
          updatedBy: 'SEED',
          objectives: {
            create: v1.objectives
              .filter((o) => o.code !== 'OEP4')
              .map((o) => ({
                code: o.code,
                statement:
                  o.code === 'OEP1'
                    ? `${o.statement} Texto ampliado para la comparación.`
                    : o.statement,
                order: o.order,
              })),
          },
          attributes: {
            create: v1.attributes.map((a) => ({
              code: a.code,
              name: a.name,
              statement: a.statement,
              order: a.order,
            })),
          },
        },
      });
      const f1 = await prisma.storedFile.create({
        data: {
          provider: 'memory',
          publicId: 'resolutions/e2e-history-1',
          url: 'memory://resolutions/e2e-history-1',
          mimeType: 'application/pdf',
          sizeBytes: 64,
          sha256: '1'.repeat(64),
        },
      });
      const f2 = await prisma.storedFile.create({
        data: {
          provider: 'memory',
          publicId: 'resolutions/e2e-history-2',
          url: 'memory://resolutions/e2e-history-2',
          mimeType: 'application/pdf',
          sizeBytes: 64,
          sha256: '2'.repeat(64),
        },
      });
      await prisma.resolution.create({
        data: {
          type: 'EDUCATIONAL_OBJECTIVE',
          number: 'E2E-128-2024',
          issuedOn: new Date('2024-02-20T00:00:00.000Z'),
          status: 'APPROVED',
          approvedAt: new Date('2024-03-01T10:00:00.000Z'),
          approvedBy: 'SEED',
          pdfFileId: f1.id,
          catalogVersionId: v1.id,
          createdBy: 'SEED',
        },
      });
      await prisma.resolution.create({
        data: {
          type: 'EDUCATIONAL_OBJECTIVE',
          number: 'E2E-210-2026',
          issuedOn: new Date('2026-05-02T00:00:00.000Z'),
          status: 'APPROVED',
          approvedAt: new Date('2026-05-10T09:00:00.000Z'),
          approvedBy: 'SEED',
          pdfFileId: f2.id,
          catalogVersionId: v2.id,
          createdBy: 'SEED',
        },
      });
    },

    async resetResolutions() {
      await prisma.resolution.deleteMany();
      await prisma.storedFile.deleteMany({ where: { publicId: { startsWith: 'resolutions/' } } });
    },

    async seedResolution(options) {
      const version = await prisma.catalogVersion.findFirstOrThrow({
        where: { status: 'IN_VALIDATION' },
      });
      const file =
        options.status === 'APPROVED'
          ? await prisma.storedFile.create({
              data: {
                provider: 'memory',
                publicId: 'resolutions/e2e-seed',
                url: 'memory://resolutions/e2e-seed',
                mimeType: 'application/pdf',
                sizeBytes: 64,
                sha256: 'e'.repeat(64),
              },
            })
          : null;

      await prisma.resolution.create({
        data: {
          type: 'EDUCATIONAL_OBJECTIVE',
          number: options.number,
          issuedOn: new Date('2026-11-10T00:00:00.000Z'),
          catalogVersionId: version.id,
          createdBy: 'SEED',
          ...(file
            ? {
                status: 'APPROVED',
                pdfFileId: file.id,
                approvedAt: new Date('2026-11-14T09:00:00.000Z'),
                approvedBy: 'SEED',
              }
            : {}),
        },
      });
    },

    async resetTemplates() {
      await prisma.$executeRawUnsafe('TRUNCATE TABLE "template_versions", "templates" CASCADE');
    },

    async seedTemplate(options = {}) {
      await prisma.template.create({
        data: {
          id: TEMPLATE_ID,
          code: 'FO-E2E',
          name: 'Anexo de prueba',
          type: 'ANNEX',
          variables: [
            { key: 'program.name', label: 'Nombre del programa' },
            { key: 'schedule.period', label: 'Periodo del cronograma' },
          ],
          createdBy: 'SEED',
          updatedBy: 'SEED',
          versions: {
            create: [
              {
                number: 1,
                status: 'PUBLISHED',
                content: '<p>{{program.name}} versión 1</p>',
                publishedAt: new Date('2026-11-01T10:00:00.000Z'),
                publishedBy: 'SEED',
                createdBy: 'SEED',
                updatedBy: 'SEED',
              },
              ...(options.withDraft
                ? [
                    {
                      number: 2,
                      status: 'DRAFT' as const,
                      content: '<p>{{program.name}} borrador de la versión 2</p>',
                      createdBy: 'SEED',
                      updatedBy: 'SEED',
                    },
                  ]
                : []),
            ],
          },
        },
      });
      return TEMPLATE_ID;
    },

    countUsersBySurname(firstSurname) {
      return prisma.user.count({ where: { firstSurname } });
    },

    async resetStakeholders() {
      await clearMinutesAndEvidences();
      await prisma.surveyResult.deleteMany();
      await prisma.responseItem.deleteMany();
      await prisma.surveyResponse.deleteMany();
      await prisma.invitation.deleteMany();
      await prisma.session.updateMany({
        where: { stakeholderListId: { not: null } },
        data: { stakeholderListId: null },
      });
      await prisma.stakeholderListMember.deleteMany();
      await prisma.stakeholderList.deleteMany();
      await prisma.stakeholder.deleteMany();
    },

    async seedStakeholder(options) {
      await ensureAuthorization();
      const row = await prisma.stakeholder.create({
        data: {
          ...(options.id ? { id: options.id } : {}),
          kind: options.kind,
          fullName: options.fullName,
          dni: options.dni ?? null,
          ruc: options.ruc ?? null,
          email: options.email ?? null,
          mobile: options.mobile ?? null,
          position: options.position ?? null,
          institution: options.institution ?? null,
          sector: options.sector ?? null,
          graduationYear: options.graduationYear ?? null,
          cycle: options.cycle ?? null,
          status: options.status ?? 'ACTIVE',
          voidReason: options.status === 'VOIDED' ? 'Motivo de prueba E2E' : null,
          voidedAt: options.status === 'VOIDED' ? new Date() : null,
          voidedBy: options.status === 'VOIDED' ? 'SEED' : null,
          createdBy: 'SEED',
        },
      });
      return row.id;
    },

    async buildStakeholderImportFile(options) {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Constituyentes');
      const headers = getStakeholderImportColumns(options.listType).map((col) => col.header);
      sheet.addRow(headers);
      for (const row of options.rows) {
        sheet.addRow([...row]);
      }
      const arrayBuffer = await workbook.xlsx.writeBuffer();
      return Buffer.from(arrayBuffer).toString('base64');
    },

    async seedSurveySession() {
      await ensureAuthorization();
      await seedParameterDefaults(prisma);
      await seedResponseScaleDefaults(prisma);
      await seedCatalogVersionDefaults(prisma);
      await seedTemplateDefaults(prisma);

      await clearMinutesAndEvidences();
      await prisma.surveyResult.deleteMany();
      await prisma.responseItem.deleteMany();
      await prisma.surveyResponse.deleteMany();
      await prisma.invitation.deleteMany();
      await prisma.surveySessionLink.deleteMany();
      await prisma.surveyQuestion.deleteMany();
      await prisma.surveySection.deleteMany();
      await prisma.survey.deleteMany();
      await prisma.sessionExecution.deleteMany();
      await prisma.attendee.deleteMany();
      await prisma.session.deleteMany();
      await prisma.scheduleActivity.deleteMany();
      await prisma.processExecution.deleteMany();

      const program = await prisma.program.findFirstOrThrow({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      const catalogVersion = await prisma.catalogVersion.findFirstOrThrow({
        where: { programId: program.id, status: 'APPROVED' },
        orderBy: [{ number: 'desc' }],
      });

      const oeExecution = await prisma.processExecution.create({
        data: {
          programId: program.id,
          type: 'P612',
          name: 'Medición anual OE 2026',
          year: 2026,
          catalogVersionId: catalogVersion.id,
          status: 'IN_PROGRESS',
          createdBy: 'SEED',
        },
      });

      const agExecution = await prisma.processExecution.create({
        data: {
          programId: program.id,
          type: 'P623',
          name: 'Medición indirecta AG 2026',
          year: 2026,
          catalogVersionId: catalogVersion.id,
          status: 'IN_PROGRESS',
          createdBy: 'SEED',
        },
      });

      const session = await prisma.session.create({
        data: {
          stakeholderType: 'EMPLOYER',
          sessionDate: new Date('2026-12-10T00:00:00.000Z'),
          startTime: '10:00',
          modality: 'VIRTUAL',
          meetingUrl: 'https://meet.example.test/e2e-session',
          recordingUrl: 'https://meet.example.test/e2e-recording',
          createdBy: 'SEED',
          executions: {
            create: [
              { processExecutionId: oeExecution.id, createdBy: 'SEED' },
              { processExecutionId: agExecution.id, createdBy: 'SEED' },
            ],
          },
        },
      });

      return {
        sessionId: session.id,
        oeExecutionId: oeExecution.id,
        agExecutionId: agExecution.id,
      };
    },

    async seedMinutesSession(options?: { withCommittee?: boolean }) {
      const seeded = await this.seedSurveySession();
      await createClosedSurveyRow(prisma, { sessionId: seeded.sessionId });
      const program = await prisma.program.findFirstOrThrow({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      await this.resetImprovementPlans();
      await prisma.committeeMember.deleteMany();
      await prisma.qualityCommittee.deleteMany();
      if (options?.withCommittee === false) {
        return seeded;
      }
      await prisma.qualityCommittee.create({
        data: {
          programId: program.id,
          periodStart: new Date('2026-01-01T00:00:00.000Z'),
          periodEnd: new Date('2026-12-31T00:00:00.000Z'),
          createdBy: 'SEED',
          members: {
            create: [
              {
                fullName: 'Presidente Ficticio E2E',
                degree: 'Dr.',
                position: 'PRESIDENT',
                createdBy: 'SEED',
              },
            ],
          },
        },
      });
      return seeded;
    },

    async seedPublicSurvey(options?: { institutions?: boolean }) {
      await ensureAuthorization();
      await seedParameterDefaults(prisma);
      await seedResponseScaleDefaults(prisma);
      await seedCatalogVersionDefaults(prisma);
      await seedTemplateDefaults(prisma);

      await clearMinutesAndEvidences();
      await prisma.surveyResult.deleteMany();
      await prisma.responseItem.deleteMany();
      await prisma.surveyResponse.deleteMany();
      await prisma.invitation.deleteMany();
      await prisma.surveySessionLink.deleteMany();
      await prisma.responseItem.deleteMany();
      await prisma.surveyResponse.deleteMany();
      await prisma.invitation.deleteMany();
      await prisma.surveySessionLink.deleteMany();
      await prisma.surveyQuestion.deleteMany();
      await prisma.surveySection.deleteMany();
      await prisma.survey.deleteMany();
      await prisma.sessionExecution.deleteMany();
      await prisma.attendee.deleteMany();
      await prisma.session.deleteMany();
      await prisma.scheduleActivity.deleteMany();
      await prisma.processExecution.deleteMany();
      await prisma.stakeholderListMember.deleteMany();
      await prisma.stakeholderList.deleteMany();
      await prisma.stakeholder.deleteMany();

      const program = await prisma.program.findFirstOrThrow({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      const catalogVersion = await prisma.catalogVersion.findFirstOrThrow({
        where: { programId: program.id, status: 'APPROVED' },
        orderBy: [{ number: 'desc' }],
      });
      const objective = await prisma.educationalObjective.findFirstOrThrow({
        where: { versionId: catalogVersion.id },
        orderBy: [{ order: 'asc' }],
      });
      const templateVersion = await prisma.templateVersion.findFirstOrThrow({
        where: { status: 'PUBLISHED' },
        orderBy: [{ createdAt: 'asc' }],
      });
      const scale = await prisma.responseScale.findFirstOrThrow({
        include: { levels: { orderBy: { order: 'asc' } } },
        orderBy: [{ createdAt: 'asc' }],
      });

      const execution = await prisma.processExecution.create({
        data: {
          programId: program.id,
          type: 'P612',
          name: 'Medición anual OE E2E 2026',
          year: 2026,
          catalogVersionId: catalogVersion.id,
          status: 'IN_PROGRESS',
          createdBy: 'SEED',
        },
      });

      const list = await prisma.stakeholderList.create({
        data: {
          programId: program.id,
          type: 'EMPLOYER',
          year: 2026,
          createdBy: 'SEED',
        },
      });

      const useInstitutions = Boolean(options?.institutions);
      const listedDni = useInstitutions ? '71111111' : '41111111';
      const secondListedDni = useInstitutions ? '72222222' : '42222222';
      const thirdListedDni = useInstitutions ? '73333333' : '43333333';
      const unlistedDni = '49999999';

      const [stk1, stk2, stk3] = useInstitutions
        ? await Promise.all([
            prisma.stakeholder.create({
              data: {
                kind: 'INSTITUTION',
                fullName: 'Tech Amazonas E2E SAC',
                ruc: '20111111111',
                sector: 'Software',
                position: 'Gerencia TI',
                email: 'contacto1@techamazonas.example.test',
                status: 'ACTIVE',
                createdBy: 'SEED',
              },
            }),
            prisma.stakeholder.create({
              data: {
                kind: 'INSTITUTION',
                fullName: 'Andes Digital E2E SAC',
                ruc: '20222222222',
                sector: 'Servicios',
                position: 'Dirección',
                email: 'contacto2@andesdigital.example.test',
                status: 'ACTIVE',
                createdBy: 'SEED',
              },
            }),
            prisma.stakeholder.create({
              data: {
                kind: 'INSTITUTION',
                fullName: 'Selva Cloud E2E SAC',
                ruc: '20333333333',
                sector: 'Tecnología',
                position: 'Gerencia General',
                email: 'contacto3@selvacloud.example.test',
                status: 'ACTIVE',
                createdBy: 'SEED',
              },
            }),
          ])
        : await Promise.all([
            prisma.stakeholder.create({
              data: {
                kind: 'PERSON',
                fullName: 'Elena Mendoza',
                dni: listedDni,
                email: 'elena.mendoza@example.test',
                position: 'Jefa de Sistemas',
                status: 'ACTIVE',
                createdBy: 'SEED',
              },
            }),
            prisma.stakeholder.create({
              data: {
                kind: 'PERSON',
                fullName: 'Jorge Salazar',
                dni: secondListedDni,
                email: 'jorge.salazar@example.test',
                position: 'Arquitecto',
                status: 'ACTIVE',
                createdBy: 'SEED',
              },
            }),
            prisma.stakeholder.create({
              data: {
                kind: 'PERSON',
                fullName: 'Rosa Huamán',
                dni: thirdListedDni,
                email: 'rosa.huaman@example.test',
                position: 'Analista',
                status: 'ACTIVE',
                createdBy: 'SEED',
              },
            }),
          ]);

      const [mem1, mem2] = await Promise.all([
        prisma.stakeholderListMember.create({
          data: {
            listId: list.id,
            stakeholderId: stk1.id,
            fullName: stk1.fullName,
            institution: useInstitutions ? stk1.fullName : null,
            ruc: useInstitutions ? stk1.ruc : null,
            representative: useInstitutions ? 'Elena Mendoza' : null,
            representativeDni: useInstitutions ? listedDni : null,
            email: stk1.email,
            position: stk1.position,
            createdBy: 'SEED',
          },
        }),
        prisma.stakeholderListMember.create({
          data: {
            listId: list.id,
            stakeholderId: stk2.id,
            fullName: stk2.fullName,
            institution: useInstitutions ? stk2.fullName : null,
            ruc: useInstitutions ? stk2.ruc : null,
            representative: useInstitutions ? 'Jorge Salazar' : null,
            representativeDni: useInstitutions ? secondListedDni : null,
            email: stk2.email,
            position: stk2.position,
            createdBy: 'SEED',
          },
        }),
        prisma.stakeholderListMember.create({
          data: {
            listId: list.id,
            stakeholderId: stk3.id,
            fullName: stk3.fullName,
            institution: useInstitutions ? stk3.fullName : null,
            ruc: useInstitutions ? stk3.ruc : null,
            representative: useInstitutions ? 'Rosa Huamán' : null,
            representativeDni: useInstitutions ? thirdListedDni : null,
            email: stk3.email,
            position: stk3.position,
            createdBy: 'SEED',
          },
        }),
      ]);

      const session = await prisma.session.create({
        data: {
          stakeholderType: 'EMPLOYER',
          stakeholderListId: list.id,
          sessionDate: new Date('2026-12-10T00:00:00.000Z'),
          startTime: '10:00',
          modality: 'IN_PERSON',
          createdBy: 'SEED',
          executions: {
            create: [{ processExecutionId: execution.id, createdBy: 'SEED' }],
          },
        },
      });

      const survey = await prisma.survey.create({
        data: {
          sessionId: session.id,
          title: 'Encuesta pública E2E 2026',
          status: 'PUBLISHED',
          minParticipation: 3,
          publishedAt: new Date('2026-12-01T10:00:00.000Z'),
          publishedBy: 'SEED',
          createdBy: 'SEED',
        },
      });

      await prisma.surveySection.create({
        data: {
          surveyId: survey.id,
          kind: 'RESPONDENT',
          title: 'Datos del participante',
          order: 1,
          createdBy: 'SEED',
          questions: {
            create: [
              {
                type: 'RESPONDENT_NAME',
                text: 'Nombres y apellidos',
                required: true,
                order: 1,
                createdBy: 'SEED',
              },
              {
                type: 'RESPONDENT_DNI',
                text: 'DNI',
                required: true,
                order: 2,
                createdBy: 'SEED',
              },
              {
                type: 'RESPONDENT_POSITION',
                text: 'Cargo o condición',
                required: true,
                order: 3,
                createdBy: 'SEED',
              },
              {
                type: 'DECLARATION',
                text: 'Acepto participar voluntariamente',
                required: true,
                order: 4,
                createdBy: 'SEED',
              },
            ],
          },
        },
      });

      await prisma.surveySection.create({
        data: {
          surveyId: survey.id,
          kind: 'PROCESS',
          title: 'Objetivos Educacionales',
          order: 2,
          processExecutionId: execution.id,
          processType: 'P612',
          templateVersionId: templateVersion.id,
          catalogVersionId: catalogVersion.id,
          createdBy: 'SEED',
          questions: {
            create: [
              {
                type: 'OE',
                educationalObjectiveId: objective.id,
                text: 'Evalúe el objetivo educacional principal',
                scaleId: scale.id,
                required: true,
                order: 1,
                createdBy: 'SEED',
              },
            ],
          },
        },
      });

      await prisma.surveySection.create({
        data: {
          surveyId: survey.id,
          kind: 'OPEN',
          title: 'Comentarios',
          order: 3,
          createdBy: 'SEED',
          questions: {
            create: [
              {
                type: 'OPEN',
                text: 'Comentarios adicionales',
                required: false,
                order: 1,
                createdBy: 'SEED',
              },
            ],
          },
        },
      });

      const invitationToken = 'e2e-inv-token-1-0123456789abcdef01234567';
      const invitationTokenSecond = 'e2e-inv-token-2-0123456789abcdef01234567';
      const sessionLinkToken = 'e2e-ses-token-1-0123456789abcdef01234567';
      const hashToken = (tok: string) => createHash('sha256').update(tok, 'utf8').digest('hex');

      await prisma.invitation.createMany({
        data: [
          {
            surveyId: survey.id,
            listMemberId: mem1.id,
            tokenHash: hashToken(invitationToken),
            status: 'SENT',
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            sentAt: new Date(),
            sendCount: 1,
            createdBy: 'SEED',
          },
          {
            surveyId: survey.id,
            listMemberId: mem2.id,
            tokenHash: hashToken(invitationTokenSecond),
            status: 'SENT',
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            sentAt: new Date(),
            sendCount: 1,
            createdBy: 'SEED',
          },
        ],
      });

      await prisma.surveySessionLink.create({
        data: {
          surveyId: survey.id,
          tokenHash: hashToken(sessionLinkToken),
          enabledAt: new Date(),
          enabledBy: 'SEED',
        },
      });

      return {
        surveyId: survey.id,
        sessionId: session.id,
        invitationToken,
        invitationTokenSecond,
        sessionLinkToken,
        listedDni,
        secondListedDni,
        thirdListedDni,
        unlistedDni,
      };
    },

    async seedInstrumentCourse(options) {
      await ensureAuthorization();
      await seedInstrumentExamples(prisma);

      const teacher = await prisma.user.findUniqueOrThrow({
        where: { email: options.teacherEmail },
        select: { id: true },
      });

      const program = await prisma.program.findFirstOrThrow({
        select: { id: true },
      });

      const studyPlan =
        (await prisma.studyPlan.findFirst({
          where: { programId: program.id, curriculumNumber: 4, version: 1 },
        })) ??
        (await prisma.studyPlan.create({
          data: {
            programId: program.id,
            curriculumNumber: 4,
            version: 1,
            status: 'CURRENT',
            createdBy: 'SEED',
          },
        }));

      const course =
        (await prisma.course.findFirst({
          where: { studyPlanId: studyPlan.id, code: 'SI-801' },
        })) ??
        (await prisma.course.create({
          data: {
            studyPlanId: studyPlan.id,
            cycle: 8,
            code: 'SI-801',
            name: 'Tesis II',
            credits: 4,
            createdBy: 'SEED',
          },
        }));

      const semester =
        (await prisma.semester.findUnique({ where: { code: '2026-II' } })) ??
        (await prisma.semester.create({
          data: {
            code: '2026-II',
            startDate: new Date('2026-08-01T00:00:00.000Z'),
            endDate: new Date('2026-12-20T00:00:00.000Z'),
            createdBy: 'SEED',
          },
        }));

      const offering = await prisma.courseOffering.upsert({
        where: {
          courseId_semesterId_group: {
            courseId: course.id,
            semesterId: semester.id,
            group: 'A',
          },
        },
        update: {
          teacherId: teacher.id,
          updatedBy: 'SEED',
        },
        create: {
          courseId: course.id,
          semesterId: semester.id,
          group: 'A',
          teacherId: teacher.id,
          createdBy: 'SEED',
        },
      });

      return {
        offeringId: offering.id,
        courseName: course.name,
        semesterCode: semester.code,
      };
    },

    async seedMeasurementCourse(options) {
      await ensureAuthorization();

      await prisma.parameter.createMany({
        data: [
          {
            key: 'UMBRAL_LOGRADO',
            value: 14,
            effectiveFromSemesterId: null,
            createdBy: 'SEED',
          },
        ],
        skipDuplicates: true,
      });

      const teacher = await prisma.user.findUniqueOrThrow({
        where: { email: options.teacherEmail },
        select: { id: true },
      });

      const program = await prisma.program.findFirstOrThrow({
        select: { id: true },
      });

      await seedCatalogVersionDefaults(prisma);

      const version = await prisma.catalogVersion.findFirstOrThrow({
        where: { programId: program.id, status: 'APPROVED' },
        include: { attributes: { orderBy: { order: 'asc' }, take: 1 } },
      });

      const attributeId = version.attributes[0]!.id;

      const studyPlan =
        (await prisma.studyPlan.findFirst({
          where: { programId: program.id, curriculumNumber: 4, version: 1 },
        })) ??
        (await prisma.studyPlan.create({
          data: {
            programId: program.id,
            curriculumNumber: 4,
            version: 1,
            status: 'CURRENT',
            createdBy: 'SEED',
          },
        }));

      const course =
        (await prisma.course.findFirst({
          where: { studyPlanId: studyPlan.id, code: 'SI-802' },
        })) ??
        (await prisma.course.create({
          data: {
            studyPlanId: studyPlan.id,
            cycle: 8,
            code: 'SI-802',
            name: 'Ingeniería de Software II',
            credits: 4,
            createdBy: 'SEED',
          },
        }));

      const semester =
        (await prisma.semester.findUnique({ where: { code: '2026-II' } })) ??
        (await prisma.semester.create({
          data: {
            code: '2026-II',
            startDate: new Date('2026-08-01T00:00:00.000Z'),
            endDate: new Date('2026-12-20T00:00:00.000Z'),
            createdBy: 'SEED',
          },
        }));

      const offering = await prisma.courseOffering.upsert({
        where: {
          courseId_semesterId_group: {
            courseId: course.id,
            semesterId: semester.id,
            group: 'A',
          },
        },
        update: { teacherId: teacher.id, updatedBy: 'SEED' },
        create: {
          courseId: course.id,
          semesterId: semester.id,
          group: 'A',
          teacherId: teacher.id,
          createdBy: 'SEED',
        },
      });

      const suffix = String(Date.now()).slice(-5);
      const studentOneName = `Ana Medición ${suffix}`;
      const studentTwoName = `Luis Medición ${suffix}`;
      const s1 = await prisma.student.upsert({
        where: { code: `2026${suffix}1` },
        update: {},
        create: {
          code: `2026${suffix}1`,
          fullName: studentOneName,
          createdBy: 'SEED',
        },
      });
      const s2 = await prisma.student.upsert({
        where: { code: `2026${suffix}2` },
        update: {},
        create: {
          code: `2026${suffix}2`,
          fullName: studentTwoName,
          createdBy: 'SEED',
        },
      });

      await prisma.enrollment.createMany({
        data: [
          {
            courseOfferingId: offering.id,
            studentId: s1.id,
            status: 'ACTIVE',
            createdBy: 'SEED',
          },
          {
            courseOfferingId: offering.id,
            studentId: s2.id,
            status: 'ACTIVE',
            createdBy: 'SEED',
          },
        ],
        skipDuplicates: true,
      });

      const instrumentTitle = `Rúbrica Medición E2E ${suffix}`;
      const instrument = await prisma.instrument.create({
        data: {
          courseOfferingId: offering.id,
          type: 'RUBRIC',
          title: instrumentTitle,
          version: 1,
          status: 'APPROVED',
          maxScore: 20,
          createdBy: teacher.id,
        },
      });

      const criterion = await prisma.instrumentCriterion.create({
        data: {
          instrumentId: instrument.id,
          order: 1,
          description: 'Diseño del sistema',
        },
      });

      await prisma.criterionLevel.create({
        data: {
          criterionId: criterion.id,
          order: 1,
          label: 'En proceso',
          descriptor: 'Cumple parcialmente',
          score: 10,
        },
      });
      const achievedLevel = await prisma.criterionLevel.create({
        data: {
          criterionId: criterion.id,
          order: 2,
          label: 'Logrado',
          descriptor: 'Cumple totalmente',
          score: 20,
        },
      });

      const indicator = await prisma.indicator.create({
        data: {
          instrumentId: instrument.id,
          attributeId,
          code: 'ID01',
          calculationMode: 'SUM',
        },
      });
      await prisma.indicatorCriterion.create({
        data: { indicatorId: indicator.id, criterionId: criterion.id },
      });

      return {
        offeringId: offering.id,
        instrumentId: instrument.id,
        instrumentTitle,
        studentOneName,
        studentTwoName,
        achievedLevelId: achievedLevel.id,
      };
    },

    async resetImprovementPlans() {
      await prisma.actionImpactEvaluation.deleteMany();
      await prisma.actionReport.deleteMany();
      await prisma.actionFollowUp.deleteMany();
      await prisma.improvementActionAttribute.deleteMany();
      await prisma.improvementActionObjective.deleteMany();
      await prisma.improvementAction.deleteMany();
      await prisma.improvementPlan.deleteMany();
      await prisma.resolution.deleteMany({ where: { type: 'IMPROVEMENT_PLAN' } });
    },

    async seedImprovementActions() {
      await ensureAuthorization();
      const scenario = await createImprovementScenario(prisma);
      const actionA = await createImprovementActionFixture(prisma, scenario, 1);
      const actionB = await createImprovementActionFixture(prisma, scenario, 2);
      return {
        actionIds: [actionA, actionB],
        actionCodes: [`AM-${scenario.programCode}-01/2027`, `AM-${scenario.programCode}-02/2027`],
      };
    },

    close() {
      return disconnect();
    },
  };
}
