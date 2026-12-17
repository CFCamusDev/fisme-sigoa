import { describe, expect, it } from 'vitest';
import {
  diffAuditSnapshots,
  formatAuditValue,
  labelAuditField,
  labelEntityType,
} from './audit-labels';

const KNOWN_AUDITED_ENTITIES = [
  'ActionFollowUp',
  'ActionImpactEvaluation',
  'ActionReport',
  'ActivationToken',
  'AlignmentMatrix',
  'AttributeResult',
  'BackupRecord',
  'CatalogVersion',
  'Course',
  'CourseImport',
  'CourseMeasurement',
  'CourseOffering',
  'EducationalObjective',
  'Enrollment',
  'EnrollmentImport',
  'Evidence',
  'GraduateAttribute',
  'ImprovementAction',
  'ImprovementPlan',
  'IndicatorResult',
  'Instrument',
  'Invitation',
  'Minutes',
  'Parameter',
  'Permission',
  'PlanAssessment',
  'ProcessExecution',
  'Program',
  'QualityCommittee',
  'ReferenceItem',
  'RefreshToken',
  'Resolution',
  'ResponseScale',
  'Role',
  'ScheduleActivity',
  'Semester',
  'Session',
  'SessionAttendees',
  'SessionConvocation',
  'Stakeholder',
  'StakeholderList',
  'StakeholderListImport',
  'StakeholderListMember',
  'StudentRecord',
  'StudyPlan',
  'Survey',
  'SurveyQuestion',
  'SurveyResponse',
  'TemplateVersion',
  'User',
] as const;

describe('audit-labels (HU-096, T-096-17)', () => {
  it('labels every known entity type', () => {
    for (const entity of KNOWN_AUDITED_ENTITIES) {
      const label = labelEntityType(entity);
      expect(label, entity).not.toContain('sin traducir');
      expect(label.length).toBeGreaterThan(0);
    }
    expect(labelEntityType('ImprovementAction')).toBe('Acción de mejora');
  });

  it('translates internal status values', () => {
    expect(formatAuditValue('status', 'IMPLEMENTED')).toBe('Implementada');
    expect(formatAuditValue('status', 'CLOSED')).toBe('Cerrado');
    expect(formatAuditValue('sourceType', 'ATTRIBUTE_RESULT')).toBe('Resultado de AG');
    expect(formatAuditValue('sourceType', 'MINUTES')).toBe('Acta');
  });

  it('formats booleans, dates and numbers', () => {
    expect(formatAuditValue('meetsTarget', true)).toBe('Sí');
    expect(formatAuditValue('incomplete', false)).toBe('No');
    expect(formatAuditValue('deadline', '2027-06-30')).toBe('30/06/2027');
    expect(formatAuditValue('sizeBytes', 1234.5)).toBe('1,234.5');
  });

  it('diffs only the changed fields', () => {
    const diff = diffAuditSnapshots(
      { status: 'APPROVED', name: 'Mismo', tags: ['a', 'b'] },
      { status: 'IN_PROGRESS', name: 'Mismo', tags: ['a', 'b'] },
    );

    expect(diff).toEqual([{ field: 'status', before: 'APPROVED', after: 'IN_PROGRESS' }]);
  });

  it('shows only the after values on creation', () => {
    const diff = diffAuditSnapshots(null, { code: 'AM-EPIS-01/2027', status: 'IDENTIFIED' });

    expect(diff).toEqual([
      { field: 'code', before: undefined, after: 'AM-EPIS-01/2027' },
      { field: 'status', before: undefined, after: 'IDENTIFIED' },
    ]);
  });

  it('keeps an unlabeled field with its technical name', () => {
    expect(labelAuditField('Parameter', 'customInternalFlag')).toBe(
      'customInternalFlag (sin traducir)',
    );
    expect(labelEntityType('CustomInternalEntity')).toBe('CustomInternalEntity (sin traducir)');
  });
});
