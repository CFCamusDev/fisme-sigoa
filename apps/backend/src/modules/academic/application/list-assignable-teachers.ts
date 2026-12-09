import {
  assignableTeacherListResponseSchema,
  type AssignableTeacherListResponse,
} from '@sigoa/shared';
import type { StudyPlanPermissionChecker, TeacherDirectory } from '../domain/ports/index.js';
import type { ListAssignableTeachersCommand } from './list-assignable-teachers.types.js';

export interface ListAssignableTeachersDependencies {
  readonly teacherDirectory: TeacherDirectory;
  readonly permissionChecker: StudyPlanPermissionChecker;
}

/**
 * Lista los docentes activos con rol TEACHER elegibles para asignación de cursos
 * (HU-051, INC-2, RF-051, RS-002). Solo expone `id` y `fullName` (Ley N° 29733).
 */
export class ListAssignableTeachersUseCase {
  constructor(private readonly deps: ListAssignableTeachersDependencies) {}

  async execute(command: ListAssignableTeachersCommand): Promise<AssignableTeacherListResponse> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'academico.editar',
      scope: 'GLOBAL',
    });

    const result = await this.deps.teacherDirectory.listAssignable({
      page: command.page,
      pageSize: command.pageSize,
    });

    return assignableTeacherListResponseSchema.parse({
      items: result.items,
      total: result.total,
      page: command.page,
      pageSize: command.pageSize,
    });
  }
}
