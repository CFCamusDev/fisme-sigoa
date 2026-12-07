import { StudyPlanNotCurrentError } from '../errors/alignment-errors.js';

export type AlignmentStudyPlanStatus = 'CURRENT' | 'HISTORICAL';

/** Solo el plan de estudios vigente (`CURRENT`) permite abrir, marcar o editar su escala. */
export function assertStudyPlanEditable(
  studyPlanId: string,
  status: AlignmentStudyPlanStatus,
): void {
  if (status !== 'CURRENT') {
    throw new StudyPlanNotCurrentError(studyPlanId);
  }
}
