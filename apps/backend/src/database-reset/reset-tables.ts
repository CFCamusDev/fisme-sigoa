export const SYSTEM_IGNORED_TABLES = ['_prisma_migrations'] as const;

export const PRESERVED_TABLES = [
  'users',
  'user_roles',
  'user_permissions',
  'roles',
  'permissions',
  'role_permissions',
  'activation_tokens',
] as const;

export const RESET_TABLES = [
  'audit_logs',
  'audit_chain_heads',
  'stored_files',
  'refresh_tokens',
  'programs',
  'attribute_results',
  'indicator_results',
  'criterion_scores',
  'student_records',
  'course_measurements',
  'enrollments',
  'indicator_criteria',
  'indicators',
  'criterion_levels',
  'instrument_criteria',
  'instrument_observations',
  'instruments',
  'students',
  'course_offerings',
  'semesters',
  'parameters',
  'response_scales',
  'scale_levels',
  'catalog_versions',
  'educational_objectives',
  'graduate_attributes',
  'improvement_plans',
  'resolutions',
  'templates',
  'template_versions',
  'stakeholders',
  'stakeholder_lists',
  'stakeholder_list_members',
  'process_executions',
  'sessions',
  'session_executions',
  'attendees',
  'session_convocations',
  'session_convocation_recipients',
  'minutes_evidences',
  'evidences',
  'quality_committees',
  'committee_members',
  'schedule_activities',
  'surveys',
  'survey_sections',
  'survey_questions',
  'invitations',
  'survey_session_links',
  'survey_responses',
  'response_items',
  'survey_results',
  'minutes_sequences',
  'minutes_contributions',
  'minutes',
  'alignment_marks',
  'alignment_matrices',
  'plan_assessment_item_courses',
  'plan_assessment_items',
  'plan_assessments',
  'study_plans',
  'courses',
  'improvement_action_sequences',
  'improvement_action_attributes',
  'improvement_action_objectives',
  'improvement_actions',
] as const;

const REGISTERED_TABLES = new Set<string>([
  ...SYSTEM_IGNORED_TABLES,
  ...PRESERVED_TABLES,
  ...RESET_TABLES,
]);

/**
 * Devuelve las tablas existentes en el esquema `public` que no están registradas en
 * `PRESERVED_TABLES`, `RESET_TABLES` ni `SYSTEM_IGNORED_TABLES`.
 */
export function findUnregisteredTables(existingTables: readonly string[]): string[] {
  return existingTables.filter((table) => !REGISTERED_TABLES.has(table));
}
