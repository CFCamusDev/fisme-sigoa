import type { AuditEntityType } from '@sigoa/shared';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';

export type AuditEntityLabelBatchResolver = (
  db: ReturnType<DbProvider['get']>,
  ids: readonly string[],
) => Promise<readonly [string, string][]>;

const DATE_FORMATTER = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'UTC',
});

const STAKEHOLDER_TYPE_LABELS: Readonly<Record<string, string>> = {
  ADVISORY_BOARD: 'Comité Consultivo',
  EMPLOYER: 'Empleadores',
  GRADUATE: 'Graduados',
  TEACHER: 'Docentes',
  STUDENT: 'Estudiantes',
};

export function formatAuditUserName(user: {
  readonly names: string;
  readonly firstSurname: string;
  readonly secondSurname: string | null;
}): string {
  return [user.names, user.firstSurname, user.secondSurname].filter(Boolean).join(' ');
}

function formatDateEsPe(date: Date): string {
  return DATE_FORMATTER.format(date);
}

function formatStakeholderType(type: string): string {
  return STAKEHOLDER_TYPE_LABELS[type] ?? type;
}

/**
 * Resolutores declarativos por lote para cada tipo de entidad auditable (HU-096, T-096-44).
 * Cada entrada ejecuta una sola consulta `findMany({ where: { id: { in: ids } } })` sin exponer PII innecesaria.
 */
export const AUDIT_ENTITY_LABEL_RESOLVERS: Record<AuditEntityType, AuditEntityLabelBatchResolver> =
  {
    ActionFollowUp: async (db, ids) => {
      const rows = await db.actionFollowUp.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, progressPercent: true, action: { select: { code: true } } },
      });
      return rows.map((r) => [r.id, `${r.action.code} · ${r.progressPercent} %`]);
    },

    ActionImpactEvaluation: async (db, ids) => {
      const rows = await db.actionImpactEvaluation.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, action: { select: { code: true } } },
      });
      return rows.map((r) => [r.id, `${r.action.code} · evaluación`]);
    },

    ActionReport: async (db, ids) => {
      const rows = await db.actionReport.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, action: { select: { code: true } } },
      });
      return rows.map((r) => [r.id, `${r.action.code} · informe`]);
    },

    ActivationToken: async (db, ids) => {
      const rows = await db.activationToken.findMany({
        where: { id: { in: [...ids] } },
        select: {
          id: true,
          user: { select: { names: true, firstSurname: true, secondSurname: true } },
        },
      });
      return rows.map((r) => [r.id, `Activación de cuenta · ${formatAuditUserName(r.user)}`]);
    },

    AlignmentMatrix: async (db, ids) => {
      const rows = await db.alignmentMatrix.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, studyPlan: { select: { curriculumNumber: true, version: true } } },
      });
      return rows.map((r) => [
        r.id,
        `Plan ${r.studyPlan.curriculumNumber} v${r.studyPlan.version}`,
      ]);
    },

    AttributeResult: async (db, ids) => {
      const rows = await db.attributeResult.findMany({
        where: { id: { in: [...ids] } },
        select: {
          id: true,
          version: true,
          attribute: { select: { code: true } },
          semester: { select: { code: true } },
        },
      });
      return rows.map((r) => [r.id, `${r.attribute.code} · ${r.semester.code} v${r.version}`]);
    },

    BackupRecord: async (db, ids) => {
      const rows = await db.backupRecord.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, fileName: true },
      });
      return rows.map((r) => [r.id, r.fileName]);
    },

    CatalogVersion: async (db, ids) => {
      const rows = await db.catalogVersion.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, number: true },
      });
      return rows.map((r) => [r.id, `v${r.number}`]);
    },

    CommitteeMember: async (db, ids) => {
      const rows = await db.committeeMember.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, fullName: true },
      });
      return rows.map((r) => [r.id, r.fullName]);
    },

    Course: async (db, ids) => {
      const rows = await db.course.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, code: true, name: true },
      });
      return rows.map((r) => [r.id, `${r.code} · ${r.name}`]);
    },

    CourseImport: async (db, ids) => {
      const rows = await db.studyPlan.findMany({
        where: { id: { in: [...ids] } },
        select: {
          id: true,
          curriculumNumber: true,
          version: true,
          program: { select: { code: true } },
        },
      });
      return rows.map((r) => [
        r.id,
        `${r.program.code} · plan ${r.curriculumNumber} v${r.version}`,
      ]);
    },

    CourseMeasurement: async (db, ids) => {
      const rows = await db.courseMeasurement.findMany({
        where: { id: { in: [...ids] } },
        select: {
          id: true,
          courseOffering: {
            select: {
              group: true,
              course: { select: { code: true } },
              semester: { select: { code: true } },
            },
          },
        },
      });
      return rows.map((r) => [
        r.id,
        `${r.courseOffering.course.code} · grupo ${r.courseOffering.group} · ${r.courseOffering.semester.code}`,
      ]);
    },

    CourseOffering: async (db, ids) => {
      const rows = await db.courseOffering.findMany({
        where: { id: { in: [...ids] } },
        select: {
          id: true,
          group: true,
          course: { select: { code: true, name: true } },
          semester: { select: { code: true } },
        },
      });
      return rows.map((r) => [
        r.id,
        `${r.course.code} · ${r.course.name} · grupo ${r.group} · ${r.semester.code}`,
      ]);
    },

    EducationalObjective: async (db, ids) => {
      const rows = await db.educationalObjective.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, code: true },
      });
      return rows.map((r) => [r.id, r.code]);
    },

    Enrollment: async (db, ids) => {
      const rows = await db.enrollment.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, student: { select: { code: true, fullName: true } } },
      });
      return rows.map((r) => [r.id, `${r.student.code} · ${r.student.fullName}`]);
    },

    EnrollmentImport: async (db, ids) => {
      const rows = await db.courseOffering.findMany({
        where: { id: { in: [...ids] } },
        select: {
          id: true,
          group: true,
          course: { select: { code: true } },
          semester: { select: { code: true } },
        },
      });
      return rows.map((r) => [r.id, `${r.course.code} · grupo ${r.group} · ${r.semester.code}`]);
    },

    Evidence: async (db, ids) => {
      const rows = await db.evidence.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, description: true },
      });
      return rows.map((r) => [r.id, r.description]);
    },

    GraduateAttribute: async (db, ids) => {
      const rows = await db.graduateAttribute.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, code: true },
      });
      return rows.map((r) => [r.id, r.code]);
    },

    ImprovementAction: async (db, ids) => {
      const rows = await db.improvementAction.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, code: true },
      });
      return rows.map((r) => [r.id, r.code]);
    },

    ImprovementPlan: async (db, ids) => {
      const rows = await db.improvementPlan.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, year: true },
      });
      return rows.map((r) => [r.id, String(r.year)]);
    },

    Indicator: async (db, ids) => {
      const rows = await db.indicator.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, code: true },
      });
      return rows.map((r) => [r.id, r.code]);
    },

    IndicatorResult: async (db, ids) => {
      const rows = await db.indicatorResult.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, indicator: { select: { code: true } } },
      });
      return rows.map((r) => [r.id, r.indicator.code]);
    },

    Instrument: async (db, ids) => {
      const rows = await db.instrument.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, title: true, version: true },
      });
      return rows.map((r) => [r.id, `${r.title} v${r.version}`]);
    },

    Invitation: async (db, ids) => {
      const rows = await db.invitation.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, survey: { select: { title: true } } },
      });
      return rows.map((r) => [r.id, r.survey.title]);
    },

    Minutes: async (db, ids) => {
      const rows = await db.minutes.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, number: true },
      });
      return rows.map((r) => [r.id, r.number]);
    },

    Parameter: async (db, ids) => {
      const rows = await db.parameter.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, key: true },
      });
      return rows.map((r) => [r.id, r.key]);
    },

    Permission: async (db, ids) => {
      const rows = await db.permission.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, code: true },
      });
      return rows.map((r) => [r.id, r.code]);
    },

    PlanAssessment: async (db, ids) => {
      const rows = await db.planAssessment.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, semester: { select: { code: true } } },
      });
      return rows.map((r) => [r.id, `Plan Assessment · ${r.semester.code}`]);
    },

    ProcessExecution: async (db, ids) => {
      const rows = await db.processExecution.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, name: true },
      });
      return rows.map((r) => [r.id, r.name]);
    },

    Program: async (db, ids) => {
      const rows = await db.program.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, code: true },
      });
      return rows.map((r) => [r.id, r.code]);
    },

    QualityCommittee: async (db, ids) => {
      const rows = await db.qualityCommittee.findMany({
        where: { id: { in: [...ids] } },
        select: {
          id: true,
          periodStart: true,
          periodEnd: true,
          program: { select: { code: true } },
        },
      });
      return rows.map((r) => [
        r.id,
        `${r.program.code} · ${formatDateEsPe(r.periodStart)} – ${formatDateEsPe(r.periodEnd)}`,
      ]);
    },

    ReferenceItem: async () => [],

    RefreshToken: async (db, ids) => {
      const rows = await db.refreshToken.findMany({
        where: { id: { in: [...ids] } },
        select: {
          id: true,
          user: { select: { names: true, firstSurname: true, secondSurname: true } },
        },
      });
      return rows.map((r) => [r.id, `Sesión de usuario · ${formatAuditUserName(r.user)}`]);
    },

    Resolution: async (db, ids) => {
      const rows = await db.resolution.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, number: true },
      });
      return rows.map((r) => [r.id, r.number]);
    },

    ResponseScale: async (db, ids) => {
      const rows = await db.responseScale.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, code: true },
      });
      return rows.map((r) => [r.id, r.code]);
    },

    Role: async (db, ids) => {
      const rows = await db.role.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, name: true },
      });
      return rows.map((r) => [r.id, r.name]);
    },

    ScheduleActivity: async (db, ids) => {
      const rows = await db.scheduleActivity.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, number: true, activity: true },
      });
      return rows.map((r) => [r.id, `${r.number}. ${r.activity}`]);
    },

    Semester: async (db, ids) => {
      const rows = await db.semester.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, code: true },
      });
      return rows.map((r) => [r.id, r.code]);
    },

    Session: async (db, ids) => {
      const rows = await db.session.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, sessionDate: true, stakeholderType: true },
      });
      return rows.map((r) => [
        r.id,
        `${formatDateEsPe(r.sessionDate)} · ${formatStakeholderType(r.stakeholderType)}`,
      ]);
    },

    SessionAttendees: async (db, ids) => {
      const rows = await db.session.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, sessionDate: true, stakeholderType: true },
      });
      return rows.map((r) => [
        r.id,
        `${formatDateEsPe(r.sessionDate)} · ${formatStakeholderType(r.stakeholderType)}`,
      ]);
    },

    SessionConvocation: async (db, ids) => {
      const rows = await db.sessionConvocation.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, snapshotDate: true, kind: true },
      });
      return rows.map((r) => [r.id, `${formatDateEsPe(r.snapshotDate)} · ${r.kind}`]);
    },

    Stakeholder: async (db, ids) => {
      const rows = await db.stakeholder.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, fullName: true },
      });
      return rows.map((r) => [r.id, r.fullName]);
    },

    StakeholderList: async (db, ids) => {
      const rows = await db.stakeholderList.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, year: true, type: true },
      });
      return rows.map((r) => [r.id, `${formatStakeholderType(r.type)} · ${r.year}`]);
    },

    StakeholderListImport: async (db, ids) => {
      const rows = await db.stakeholderList.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, year: true, type: true },
      });
      return rows.map((r) => [r.id, `${formatStakeholderType(r.type)} · ${r.year}`]);
    },

    StakeholderListMember: async (db, ids) => {
      const rows = await db.stakeholderListMember.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, fullName: true },
      });
      return rows.map((r) => [r.id, r.fullName]);
    },

    Student: async (db, ids) => {
      const rows = await db.student.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, code: true, fullName: true },
      });
      return rows.map((r) => [r.id, `${r.code} · ${r.fullName}`]);
    },

    StudentRecord: async (db, ids) => {
      const rows = await db.studentRecord.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, student: { select: { code: true, fullName: true } } },
      });
      return rows.map((r) => [r.id, `${r.student.code} · ${r.student.fullName}`]);
    },

    StudyPlan: async (db, ids) => {
      const rows = await db.studyPlan.findMany({
        where: { id: { in: [...ids] } },
        select: {
          id: true,
          curriculumNumber: true,
          version: true,
          program: { select: { code: true } },
        },
      });
      return rows.map((r) => [
        r.id,
        `${r.program.code} · plan ${r.curriculumNumber} v${r.version}`,
      ]);
    },

    Survey: async (db, ids) => {
      const rows = await db.survey.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, title: true },
      });
      return rows.map((r) => [r.id, r.title]);
    },

    SurveyQuestion: async (db, ids) => {
      const rows = await db.surveyQuestion.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, text: true },
      });
      return rows.map((r) => [r.id, r.text]);
    },

    SurveyResponse: async (db, ids) => {
      const rows = await db.surveyResponse.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, survey: { select: { title: true } } },
      });
      return rows.map((r) => [r.id, r.survey.title]);
    },

    SurveySection: async (db, ids) => {
      const rows = await db.surveySection.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, title: true },
      });
      return rows.map((r) => [r.id, r.title]);
    },

    Template: async (db, ids) => {
      const rows = await db.template.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, code: true, name: true },
      });
      return rows.map((r) => [r.id, `${r.code} · ${r.name}`]);
    },

    TemplateVersion: async (db, ids) => {
      const rows = await db.templateVersion.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, number: true, template: { select: { code: true } } },
      });
      return rows.map((r) => [r.id, `${r.template.code} v${r.number}`]);
    },

    User: async (db, ids) => {
      const rows = await db.user.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, names: true, firstSurname: true, secondSurname: true },
      });
      return rows.map((r) => [r.id, formatAuditUserName(r)]);
    },
  };
