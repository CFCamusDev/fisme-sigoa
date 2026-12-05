export const STUDY_PLAN_STATUSES = ['CURRENT', 'HISTORICAL'] as const;

export type StudyPlanStatus = (typeof STUDY_PLAN_STATUSES)[number];
