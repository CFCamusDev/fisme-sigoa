import {
  COURSE_IMPORT_MAX_FILE_BYTES,
  importCoursesResponseSchema,
  type ImportCoursesResponse,
} from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { InvalidImportFileError } from '../domain/errors/invalid-import-file-error.js';
import { NothingToImportError } from '../domain/errors/nothing-to-import-error.js';
import { StudyPlanNotFoundError } from '../domain/errors/study-plan-not-found-error.js';
import { analyzeCourseImport } from '../domain/policies/analyze-course-import.js';
import type {
  CourseImportFileReader,
  CourseRepository,
  StudyPlanPermissionChecker,
  StudyPlanRepository,
} from '../domain/ports/index.js';
import type { ImportCoursesCommand } from './import-courses.types.js';

export interface ImportCoursesDependencies {
  readonly studyPlanRepository: StudyPlanRepository;
  readonly courseRepository: CourseRepository;
  readonly fileReader: CourseImportFileReader;
  readonly permissionChecker: StudyPlanPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Previsualiza o confirma la importación de cursos desde un archivo Excel para un plan
 * de estudios, revalidando y bloqueando el plan al confirmar (HU-050, RF-050, RS-074).
 */
export class ImportCoursesUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: ImportCoursesDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: ImportCoursesCommand): Promise<ImportCoursesResponse> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'academico.importar',
      scope: 'GLOBAL',
    });

    if (command.buffer.length === 0 || command.buffer.length > COURSE_IMPORT_MAX_FILE_BYTES) {
      throw new InvalidImportFileError(
        'El archivo Excel está vacío o supera el tamaño máximo permitido de 2 MiB.',
      );
    }

    if (command.mode === 'preview') {
      const rawRows = await this.deps.fileReader.read(command.buffer);

      return await this.deps.unitOfWork.run(async () => {
        const studyPlan = await this.deps.studyPlanRepository.findByIdForUpdate(
          command.studyPlanId,
        );
        if (!studyPlan) {
          throw new StudyPlanNotFoundError(command.studyPlanId);
        }

        const existingCourses = await this.deps.courseRepository.listByPlan(studyPlan.id);
        const analysis = analyzeCourseImport({
          rows: rawRows,
          existingCodes: existingCourses.map((course) => course.code),
        });

        return importCoursesResponseSchema.parse({
          mode: 'preview',
          rows: analysis.rows,
          validCount: analysis.validCount,
          invalidCount: analysis.invalidCount,
          importedCount: 0,
        });
      });
    }

    return await this.deps.unitOfWork.run(async () => {
      const studyPlan = await this.deps.studyPlanRepository.findByIdForUpdate(command.studyPlanId);
      if (!studyPlan) {
        throw new StudyPlanNotFoundError(command.studyPlanId);
      }

      const rawRows = await this.deps.fileReader.read(command.buffer);
      const existingCourses = await this.deps.courseRepository.listByPlan(studyPlan.id);
      const analysis = analyzeCourseImport({
        rows: rawRows,
        existingCodes: existingCourses.map((course) => course.code),
      });

      if (analysis.validCourses.length === 0) {
        throw new NothingToImportError();
      }

      const now = this.clock();
      const created = await this.deps.courseRepository.createMany(
        analysis.validCourses.map((item) => ({
          studyPlanId: studyPlan.id,
          cycle: item.cycle,
          code: item.code,
          name: item.name,
          credits: item.credits,
          actorId: command.actorId,
          now,
        })),
      );

      await this.deps.auditLogger.log({
        action: 'CREATE',
        entity: 'CourseImport',
        entityId: studyPlan.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: null,
        after: {
          studyPlanId: studyPlan.id,
          totalRows: analysis.rows.length,
          importedCount: created.length,
          rejectedCount: analysis.invalidCount,
          importedCodes: created.map((course) => course.code),
        },
      });

      return importCoursesResponseSchema.parse({
        mode: 'confirm',
        rows: analysis.rows,
        validCount: analysis.validCount,
        invalidCount: analysis.invalidCount,
        importedCount: created.length,
      });
    });
  }
}
