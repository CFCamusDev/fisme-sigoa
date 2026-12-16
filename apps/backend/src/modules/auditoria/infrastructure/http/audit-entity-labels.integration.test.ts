import { AUDIT_ENTITY_TYPES, AUDIT_PAGE_SIZE_MAX, auditLogPageSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

/** `ReferenceItem` corresponde al módulo de referencia comentado sin tabla en Prisma. */
const NON_PERSISTED_TYPES = new Set<string>(['ReferenceItem']);

describe('GET /auditoria entity labels coverage (PostgreSQL real, HU-096, T-096-45)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-audit-entity-labels',
  });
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
        emailSender: new InMemoryEmailSender(),
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('returns a non null label for every existing record and null for a deleted one', async () => {
    const admin = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['ADMINISTRATOR'],
    });

    const user = await prisma.user.create({
      data: {
        names: 'Ana',
        firstSurname: 'Rojas',
        secondSurname: null,
        email: 'ana.coverage@example.test',
      },
    });
    const refreshToken = await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: 'hash-coverage-refresh',
        expiresAt: new Date('2027-12-31T00:00:00.000Z'),
      },
    });
    const activationToken = await prisma.activationToken.create({
      data: {
        userId: user.id,
        tokenHash: 'hash-coverage-activation',
        expiresAt: new Date('2027-12-31T00:00:00.000Z'),
      },
    });
    const role = await prisma.role.create({
      data: { code: 'COVERAGE_ROLE', name: 'Rol Cobertura' },
    });
    const permission = await prisma.permission.findFirstOrThrow();

    const program = await prisma.program.create({
      data: { code: 'EPIS-COV', name: 'Sistemas', faculty: 'FISME' },
    });
    const semester = await prisma.semester.create({
      data: {
        code: '2027-1',
        startDate: new Date('2027-03-01T00:00:00.000Z'),
        endDate: new Date('2027-07-31T00:00:00.000Z'),
      },
    });
    const parameter = await prisma.parameter.create({
      data: { key: 'COV_PARAM', value: 70, effectiveFromSemesterId: semester.id },
    });
    const scale = await prisma.responseScale.create({
      data: { code: 'COV_SCALE', name: 'Escala Cobertura', type: 'LIKERT' },
    });
    const catalogVersion = await prisma.catalogVersion.create({
      data: { programId: program.id, number: 1, status: 'APPROVED' },
    });
    const objective = await prisma.educationalObjective.create({
      data: {
        versionId: catalogVersion.id,
        code: 'OEP1',
        statement: 'Objetivo 1',
        order: 1,
      },
    });
    const attribute = await prisma.graduateAttribute.create({
      data: {
        versionId: catalogVersion.id,
        code: 'AG-C01',
        name: 'Atributo 1',
        statement: 'Enunciado 1',
        order: 1,
      },
    });
    const resolution = await prisma.resolution.create({
      data: {
        type: 'EDUCATIONAL_OBJECTIVE',
        number: 'RD-COV-01/2027',
        issuedOn: new Date('2027-03-10T00:00:00.000Z'),
        status: 'REGISTERED',
        createdBy: user.id,
      },
    });
    const template = await prisma.template.create({
      data: { code: 'TPL-COV', name: 'Plantilla Cobertura', type: 'MINUTES', variables: [] },
    });
    const templateVersion = await prisma.templateVersion.create({
      data: {
        templateId: template.id,
        number: 1,
        status: 'PUBLISHED',
        content: '<p>Acta</p>',
        publishedAt: new Date('2027-03-01T00:00:00.000Z'),
        publishedBy: user.id,
      },
    });
    const committee = await prisma.qualityCommittee.create({
      data: {
        programId: program.id,
        periodStart: new Date('2027-01-01T00:00:00.000Z'),
        periodEnd: new Date('2027-12-31T00:00:00.000Z'),
        createdBy: user.id,
      },
    });
    const committeeMember = await prisma.committeeMember.create({
      data: {
        committeeId: committee.id,
        fullName: 'Dra. Elena Ríos',
        degree: 'Dra.',
        position: 'PRESIDENT',
        createdBy: user.id,
      },
    });
    const stakeholder = await prisma.stakeholder.create({
      data: { kind: 'PERSON', fullName: 'Juan Pérez', createdBy: user.id },
    });
    const stakeholderList = await prisma.stakeholderList.create({
      data: { programId: program.id, type: 'EMPLOYER', year: 2027, createdBy: user.id },
    });
    const stakeholderListMember = await prisma.stakeholderListMember.create({
      data: {
        listId: stakeholderList.id,
        stakeholderId: stakeholder.id,
        fullName: 'Empresa SAC',
        createdBy: user.id,
      },
    });
    const processExecution = await prisma.processExecution.create({
      data: {
        programId: program.id,
        type: 'P622',
        name: 'Proceso 2027',
        year: 2027,
        semesterId: semester.id,
        catalogVersionId: catalogVersion.id,
        status: 'IN_PROGRESS',
        createdBy: user.id,
      },
    });
    const scheduleActivity = await prisma.scheduleActivity.create({
      data: {
        processExecutionId: processExecution.id,
        number: 1,
        activity: 'Convocatoria inicial',
        responsible: 'Presidente',
        createdBy: user.id,
      },
    });
    const session = await prisma.session.create({
      data: {
        stakeholderType: 'EMPLOYER',
        stakeholderListId: stakeholderList.id,
        sessionDate: new Date('2027-04-10T00:00:00.000Z'),
        startTime: '10:00',
        modality: 'VIRTUAL',
        meetingUrl: 'https://meet.example.test/sala',
        recordingUrl: 'https://rec.example.test/sala',
        createdBy: user.id,
      },
    });
    const evidence = await prisma.evidence.create({
      data: {
        sessionId: session.id,
        kind: 'LINK',
        linkUrl: 'https://example.test/evidencia',
        description: 'Captura de reunión',
        uploadedBy: user.id,
      },
    });
    const sessionConvocation = await prisma.sessionConvocation.create({
      data: {
        sessionId: session.id,
        kind: 'CONVOCATION',
        snapshotDate: new Date('2027-04-10T00:00:00.000Z'),
        snapshotStartTime: '10:00',
        snapshotModality: 'VIRTUAL',
        createdBy: user.id,
      },
    });
    const minutes = await prisma.minutes.create({
      data: {
        sessionId: session.id,
        programId: program.id,
        year: 2027,
        sequence: 1,
        number: 'AM-COV-01/2027',
        status: 'DRAFT',
        templateVersionId: templateVersion.id,
        content: { schemaVersion: 1 },
        createdBy: user.id,
      },
    });
    const survey = await prisma.survey.create({
      data: {
        sessionId: session.id,
        title: 'Encuesta Empleadores 2027',
        status: 'PUBLISHED',
        minParticipation: 50,
        createdBy: user.id,
      },
    });
    const surveySection = await prisma.surveySection.create({
      data: {
        surveyId: survey.id,
        kind: 'OPEN',
        title: 'Sección 1',
        order: 1,
        createdBy: user.id,
      },
    });
    const surveyQuestion = await prisma.surveyQuestion.create({
      data: {
        sectionId: surveySection.id,
        type: 'OPEN',
        text: 'Pregunta 1',
        scaleId: scale.id,
        order: 1,
        createdBy: user.id,
      },
    });
    const invitation = await prisma.invitation.create({
      data: {
        surveyId: survey.id,
        listMemberId: stakeholderListMember.id,
        tokenHash: 'inv-hash-cov',
        status: 'SENT',
        expiresAt: new Date('2027-12-31T00:00:00.000Z'),
        createdBy: user.id,
      },
    });
    const surveyResponse = await prisma.surveyResponse.create({
      data: {
        surveyId: survey.id,
        listMemberId: stakeholderListMember.id,
        channel: 'INVITATION',
        invitationId: invitation.id,
        declarationAccepted: true,
        submittedAt: new Date('2027-04-15T10:00:00.000Z'),
      },
    });
    const studyPlan = await prisma.studyPlan.create({
      data: {
        programId: program.id,
        curriculumNumber: 1,
        version: 1,
        status: 'CURRENT',
        createdBy: user.id,
      },
    });
    const course = await prisma.course.create({
      data: {
        studyPlanId: studyPlan.id,
        cycle: 1,
        code: 'SI-101',
        name: 'Algoritmos',
        credits: 4,
        createdBy: user.id,
      },
    });
    const courseOffering = await prisma.courseOffering.create({
      data: {
        courseId: course.id,
        semesterId: semester.id,
        group: 'A',
        createdBy: user.id,
      },
    });
    const student = await prisma.student.create({
      data: { code: '20270001', fullName: 'Pedro Quispe', createdBy: user.id },
    });
    const enrollment = await prisma.enrollment.create({
      data: {
        courseOfferingId: courseOffering.id,
        studentId: student.id,
        status: 'ACTIVE',
        createdBy: user.id,
      },
    });
    const alignmentMatrix = await prisma.alignmentMatrix.create({
      data: {
        studyPlanId: studyPlan.id,
        catalogVersionId: catalogVersion.id,
        markScale: ['I', 'R', 'D'],
        createdBy: user.id,
      },
    });
    const planAssessment = await prisma.planAssessment.create({
      data: {
        executionId: processExecution.id,
        semesterId: semester.id,
        catalogVersionId: catalogVersion.id,
        status: 'DRAFT',
        createdBy: user.id,
      },
    });
    const instrument = await prisma.instrument.create({
      data: {
        courseOfferingId: courseOffering.id,
        type: 'RUBRIC',
        title: 'Rúbrica Cobertura',
        version: 1,
        status: 'APPROVED',
        maxScore: 20,
        createdBy: user.id,
      },
    });
    const indicator = await prisma.indicator.create({
      data: {
        instrumentId: instrument.id,
        attributeId: attribute.id,
        code: 'ID01',
        calculationMode: 'AVERAGE',
      },
    });
    const courseMeasurement = await prisma.courseMeasurement.create({
      data: {
        courseOfferingId: courseOffering.id,
        instrumentId: instrument.id,
        status: 'REVIEWED',
        createdBy: user.id,
      },
    });
    const studentRecord = await prisma.studentRecord.create({
      data: {
        measurementId: courseMeasurement.id,
        studentId: student.id,
        status: 'EVALUATED',
        createdBy: user.id,
      },
    });
    const indicatorResult = await prisma.indicatorResult.create({
      data: {
        measurementId: courseMeasurement.id,
        indicatorId: indicator.id,
        achievedCount: 1,
        notAchievedCount: 0,
        evaluatedCount: 1,
        threshold: 14,
        target: 70,
      },
    });
    const attributeResult = await prisma.attributeResult.create({
      data: {
        semesterId: semester.id,
        attributeId: attribute.id,
        version: 1,
        combinedAchievement: 80,
        target: 70,
        meetsTarget: true,
        incomplete: false,
        parametersSnapshot: {},
        calculatedBy: user.id,
        calculatedAt: new Date('2027-07-01T00:00:00.000Z'),
      },
    });
    const improvementPlan = await prisma.improvementPlan.create({
      data: { programId: program.id, year: 2027, status: 'DRAFT', createdBy: user.id },
    });
    const improvementAction = await prisma.improvementAction.create({
      data: {
        programId: program.id,
        year: 2027,
        sequence: 1,
        code: 'AM-EPIS-01/2027',
        name: 'Acción cobertura',
        sourceType: 'ATTRIBUTE_RESULT',
        attributeResultId: attributeResult.id,
        description: 'Acción cobertura',
        resources: 'Equipo',
        goals: 'Meta 70%',
        deadline: new Date('2027-12-01T00:00:00.000Z'),
        responsibleMemberId: committeeMember.id,
        status: 'IDENTIFIED',
        createdBy: user.id,
      },
    });
    const actionFollowUp = await prisma.actionFollowUp.create({
      data: {
        actionId: improvementAction.id,
        progressPercent: 50,
        comment: 'Avance',
        createdBy: user.id,
      },
    });
    const actionReport = await prisma.actionReport.create({
      data: {
        actionId: improvementAction.id,
        summary: 'Resumen',
        results: 'Resultados',
        createdBy: user.id,
      },
    });
    const actionImpact = await prisma.actionImpactEvaluation.create({
      data: {
        actionId: improvementAction.id,
        assessment: 'Impacto positivo',
        createdBy: user.id,
      },
    });
    const backupRecord = await prisma.backupRecord.create({
      data: {
        type: 'MANUAL',
        status: 'COMPLETED',
        fileName: 'cov-backup.dump',
        sizeBytes: 1024n,
        sha256: 'a'.repeat(64),
        startedAt: new Date('2027-04-01T10:00:00.000Z'),
        completedAt: new Date('2027-04-01T10:01:00.000Z'),
      },
    });

    const entityIds: Record<string, string> = {
      ActionFollowUp: actionFollowUp.id,
      ActionImpactEvaluation: actionImpact.id,
      ActionReport: actionReport.id,
      ActivationToken: activationToken.id,
      AlignmentMatrix: alignmentMatrix.id,
      AttributeResult: attributeResult.id,
      BackupRecord: backupRecord.id,
      CatalogVersion: catalogVersion.id,
      CommitteeMember: committeeMember.id,
      Course: course.id,
      CourseImport: studyPlan.id,
      CourseMeasurement: courseMeasurement.id,
      CourseOffering: courseOffering.id,
      EducationalObjective: objective.id,
      Enrollment: enrollment.id,
      EnrollmentImport: courseOffering.id,
      Evidence: evidence.id,
      GraduateAttribute: attribute.id,
      ImprovementAction: improvementAction.id,
      ImprovementPlan: improvementPlan.id,
      Indicator: indicator.id,
      IndicatorResult: indicatorResult.id,
      Instrument: instrument.id,
      Invitation: invitation.id,
      Minutes: minutes.id,
      Parameter: parameter.id,
      Permission: permission.id,
      PlanAssessment: planAssessment.id,
      ProcessExecution: processExecution.id,
      Program: program.id,
      QualityCommittee: committee.id,
      RefreshToken: refreshToken.id,
      Resolution: resolution.id,
      ResponseScale: scale.id,
      Role: role.id,
      ScheduleActivity: scheduleActivity.id,
      Semester: semester.id,
      Session: session.id,
      SessionAttendees: session.id,
      SessionConvocation: sessionConvocation.id,
      Stakeholder: stakeholder.id,
      StakeholderList: stakeholderList.id,
      StakeholderListImport: stakeholderList.id,
      StakeholderListMember: stakeholderListMember.id,
      Student: student.id,
      StudentRecord: studentRecord.id,
      StudyPlan: studyPlan.id,
      Survey: survey.id,
      SurveyQuestion: surveyQuestion.id,
      SurveyResponse: surveyResponse.id,
      SurveySection: surveySection.id,
      Template: template.id,
      TemplateVersion: templateVersion.id,
      User: user.id,
    };

    const persistedTypes = AUDIT_ENTITY_TYPES.filter((t) => !NON_PERSISTED_TYPES.has(t));
    expect(Object.keys(entityIds).sort()).toEqual([...persistedTypes].sort());

    await unitOfWork.run(async () => {
      for (const entity of persistedTypes) {
        await auditServices.auditLogger.log({
          actor: user.id,
          action: 'CREATE',
          entity,
          entityId: entityIds[entity]!,
          after: { ok: true },
        });
      }
    });

    const res = await request(app)
      .get(`/auditoria?page=1&pageSize=${AUDIT_PAGE_SIZE_MAX}`)
      .set('Authorization', `Bearer ${admin.token}`);

    expect(res.status).toBe(200);
    const page = auditLogPageSchema.parse(res.body);
    const byEntity = new Map(page.items.map((item) => [item.entity, item]));

    for (const entity of persistedTypes) {
      const row = byEntity.get(entity);
      expect(row, `Missing audit row for ${entity}`).toBeDefined();
      expect(row?.entityLabel, `Null label for ${entity}`).not.toBeNull();
    }

    await prisma.backupRecord.delete({ where: { id: backupRecord.id } });
    await unitOfWork.run(async () => {
      await auditServices.auditLogger.log({
        actor: user.id,
        action: 'UPDATE',
        entity: 'BackupRecord',
        entityId: backupRecord.id,
        after: { deleted: true },
      });
    });

    const deletedRes = await request(app)
      .get('/auditoria?entity=BackupRecord&page=1&pageSize=10')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(deletedRes.status).toBe(200);
    const deletedPage = auditLogPageSchema.parse(deletedRes.body);
    expect(deletedPage.items[0]?.entityLabel).toBeNull();
  }, 5_000);
});
