import {
  ENROLLMENT_IMPORT_MAX_FILE_BYTES,
  importEnrollmentResponseSchema,
  type ImportEnrollmentResponseDto,
} from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { Student } from '../domain/entities/student.js';
import { CourseOfferingNotFoundError } from '../domain/errors/course-offering-not-found-error.js';
import { InvalidImportFileError } from '../domain/errors/invalid-import-file-error.js';
import { NothingToImportError } from '../domain/errors/nothing-to-import-error.js';
import { StudentDniAlreadyExistsError } from '../domain/errors/student-dni-already-exists-error.js';
import {
  analyzeEnrollmentImport,
  type RawEnrollmentImportRow,
} from '../domain/policies/analyze-enrollment-import.js';
import { normalizeStudentCode } from '../domain/policies/student-code.js';
import type {
  CourseOfferingRepository,
  EnrollmentImportFileReader,
  EnrollmentRepository,
  StudentRepository,
  StudyPlanPermissionChecker,
} from '../domain/ports/index.js';
import type { ImportEnrollmentCommand } from './import-enrollment.types.js';

export interface ImportEnrollmentDependencies {
  readonly courseOfferingRepository: CourseOfferingRepository;
  readonly studentRepository: StudentRepository;
  readonly enrollmentRepository: EnrollmentRepository;
  readonly fileReader: EnrollmentImportFileReader;
  readonly permissionChecker: StudyPlanPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

const DNI_PATTERN = /^\d{8}$/;

function extractLookupKeys(rawRows: readonly RawEnrollmentImportRow[]): {
  readonly codes: string[];
  readonly dnis: string[];
} {
  const codeSet = new Set<string>();
  const dniSet = new Set<string>();

  for (const row of rawRows) {
    if (row.code !== null && row.code.trim() !== '') {
      codeSet.add(normalizeStudentCode(row.code));
    }
    if (row.dni !== null) {
      const trimmedDni = row.dni.trim();
      if (DNI_PATTERN.test(trimmedDni)) {
        dniSet.add(trimmedDni);
      }
    }
  }

  return {
    codes: [...codeSet],
    dnis: [...dniSet],
  };
}

function mergeKnownStudents(
  byCode: readonly Student[],
  byDni: readonly Student[],
): readonly Student[] {
  const map = new Map<string, Student>();
  for (const student of byCode) {
    map.set(student.id, student);
  }
  for (const student of byDni) {
    map.set(student.id, student);
  }
  return [...map.values()];
}

/**
 * Previews or confirms student enrollment import from an Excel file for a course offering,
 * locking the offering on confirmation and reusing existing students by code (HU-052, RF-052, RS-074).
 */
export class ImportEnrollmentUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: ImportEnrollmentDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: ImportEnrollmentCommand): Promise<ImportEnrollmentResponseDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'academico.importar',
      scope: 'GLOBAL',
    });

    if (command.buffer.length === 0 || command.buffer.length > ENROLLMENT_IMPORT_MAX_FILE_BYTES) {
      throw new InvalidImportFileError(
        'El archivo Excel está vacío o supera el tamaño máximo permitido de 2 MiB.',
      );
    }

    if (command.mode === 'preview') {
      const rawRows = await this.deps.fileReader.read(command.buffer);
      const { codes, dnis } = extractLookupKeys(rawRows);

      return await this.deps.unitOfWork.run(async () => {
        const offering = await this.deps.courseOfferingRepository.findByIdForUpdate(
          command.courseOfferingId,
        );
        if (!offering) {
          throw new CourseOfferingNotFoundError(command.courseOfferingId);
        }

        const [byCode, byDni, enrolledStudentIds] = await Promise.all([
          this.deps.studentRepository.findByCodes(codes),
          this.deps.studentRepository.findByDnis(dnis),
          this.deps.enrollmentRepository.listStudentIdsByOffering(offering.id),
        ]);

        const analysis = analyzeEnrollmentImport({
          rows: rawRows,
          knownStudents: mergeKnownStudents(byCode, byDni),
          enrolledStudentIds,
        });

        return importEnrollmentResponseSchema.parse({
          mode: 'preview',
          rows: analysis.rows,
          validCount: analysis.validCount,
          invalidCount: analysis.invalidCount,
          importedCount: 0,
          createdStudentsCount: analysis.createdStudentsCount,
          reusedStudentsCount: analysis.reusedStudentsCount,
        });
      });
    }

    return await this.deps.unitOfWork.run(async () => {
      const offering = await this.deps.courseOfferingRepository.findByIdForUpdate(
        command.courseOfferingId,
      );
      if (!offering) {
        throw new CourseOfferingNotFoundError(command.courseOfferingId);
      }

      const rawRows = await this.deps.fileReader.read(command.buffer);
      const { codes, dnis } = extractLookupKeys(rawRows);

      const [byCode, byDni, enrolledStudentIds] = await Promise.all([
        this.deps.studentRepository.findByCodes(codes),
        this.deps.studentRepository.findByDnis(dnis),
        this.deps.enrollmentRepository.listStudentIdsByOffering(offering.id),
      ]);

      const analysis = analyzeEnrollmentImport({
        rows: rawRows,
        knownStudents: mergeKnownStudents(byCode, byDni),
        enrolledStudentIds,
      });

      if (analysis.validItems.length === 0) {
        throw new NothingToImportError();
      }

      const now = this.clock();
      const newItems = analysis.validItems.filter((item) => item.studentOrigin === 'NEW');
      const createdStudentsCount =
        newItems.length > 0
          ? await this.deps.studentRepository.createManyIgnoringDuplicates(
              newItems.map((item) => ({
                code: item.code,
                fullName: item.fullName,
                dni: item.dni,
                email: item.email,
                actorId: command.actorId,
                now,
              })),
            )
          : 0;

      const resolvedStudents = await this.deps.studentRepository.findByCodes(
        analysis.validItems.map((item) => item.code),
      );
      const studentIdByCode = new Map(
        resolvedStudents.map((student) => [normalizeStudentCode(student.code), student.id]),
      );

      const enrollmentInputs = analysis.validItems.map((item) => {
        const studentId = studentIdByCode.get(item.code);
        if (!studentId) {
          throw new StudentDniAlreadyExistsError();
        }
        return {
          courseOfferingId: offering.id,
          studentId,
          status: 'ACTIVE' as const,
          actorId: command.actorId,
          now,
        };
      });

      const importedCount = await this.deps.enrollmentRepository.createMany(enrollmentInputs);
      const reusedStudentsCount = analysis.validItems.length - createdStudentsCount;

      await this.deps.auditLogger.log({
        action: 'CREATE',
        entity: 'EnrollmentImport',
        entityId: offering.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: null,
        after: {
          courseOfferingId: offering.id,
          totalRows: analysis.rows.length,
          importedCount,
          createdStudentsCount,
          reusedStudentsCount,
          invalidCount: analysis.invalidCount,
        },
      });

      return importEnrollmentResponseSchema.parse({
        mode: 'confirm',
        rows: analysis.rows,
        validCount: analysis.validCount,
        invalidCount: analysis.invalidCount,
        importedCount,
        createdStudentsCount,
        reusedStudentsCount,
      });
    });
  }
}
