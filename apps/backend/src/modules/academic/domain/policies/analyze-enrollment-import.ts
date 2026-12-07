import type { Student } from '../entities/student.js';
import { ImportTooManyRowsError } from '../errors/import-too-many-rows-error.js';
import { isValidStudentCode, normalizeStudentCode } from './student-code.js';

export const ENROLLMENT_IMPORT_MAX_ROWS = 500;
export const STUDENT_FULL_NAME_MAX_LENGTH = 200;
export const STUDENT_EMAIL_MAX_LENGTH = 254;

const STUDENT_DNI_PATTERN = /^\d{8}$/;
const SIMPLE_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface RawEnrollmentImportRow {
  readonly rowNumber: number;
  readonly code: string | null;
  readonly fullName: string | null;
  readonly dni: string | null;
  readonly email: string | null;
}

export interface EnrollmentImportRowAnalysis {
  readonly rowNumber: number;
  readonly code: string | null;
  readonly fullName: string | null;
  readonly status: 'VALID' | 'INVALID';
  readonly studentOrigin: 'NEW' | 'REUSED' | null;
  readonly errors: readonly string[];
}

export interface ValidEnrollmentImportItem {
  readonly rowNumber: number;
  readonly code: string;
  readonly fullName: string;
  readonly dni: string | null;
  readonly email: string | null;
  readonly studentOrigin: 'NEW' | 'REUSED';
  readonly existingStudentId: string | null;
}

export interface EnrollmentImportAnalysis {
  readonly rows: readonly EnrollmentImportRowAnalysis[];
  readonly validItems: readonly ValidEnrollmentImportItem[];
  readonly validCount: number;
  readonly invalidCount: number;
  readonly createdStudentsCount: number;
  readonly reusedStudentsCount: number;
}

function trimToNull(raw: string | null): string | null {
  if (raw === null) {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Analyzes raw rows from an enrollment Excel file, validating format, file duplicates,
 * existing enrollment in the course offering, and DNI uniqueness across students (HU-052, RS-074).
 */
export function analyzeEnrollmentImport(input: {
  rows: readonly RawEnrollmentImportRow[];
  knownStudents: readonly Pick<Student, 'id' | 'code' | 'dni'>[];
  enrolledStudentIds: readonly string[];
  maxRows?: number;
}): EnrollmentImportAnalysis {
  const maxRows = input.maxRows ?? ENROLLMENT_IMPORT_MAX_ROWS;
  if (input.rows.length > maxRows) {
    throw new ImportTooManyRowsError(maxRows);
  }

  const byCode = new Map<string, Pick<Student, 'id' | 'code' | 'dni'>>();
  const byDni = new Map<string, Pick<Student, 'id' | 'code' | 'dni'>>();
  for (const student of input.knownStudents) {
    const normalized = normalizeStudentCode(student.code);
    byCode.set(normalized, student);
    if (student.dni !== null) {
      byDni.set(student.dni, student);
    }
  }

  const enrolledSet = new Set(input.enrolledStudentIds);
  const seenCodesInFile = new Set<string>();
  const seenDnisInFile = new Set<string>();

  const analyzedRows: EnrollmentImportRowAnalysis[] = [];
  const validItems: ValidEnrollmentImportItem[] = [];
  let createdStudentsCount = 0;
  let reusedStudentsCount = 0;

  for (const row of input.rows) {
    const errors: string[] = [];

    const rawCode = trimToNull(row.code);
    const normalizedCode = rawCode !== null ? normalizeStudentCode(rawCode) : null;
    const fullName = trimToNull(row.fullName);
    const dni = trimToNull(row.dni);
    const emailRaw = trimToNull(row.email);
    const email = emailRaw !== null ? emailRaw.toLowerCase() : null;

    if (normalizedCode === null) {
      errors.push('El código del estudiante es obligatorio.');
    } else if (!isValidStudentCode(normalizedCode)) {
      errors.push(
        'El código del estudiante debe tener entre 1 y 20 caracteres alfanuméricos o guiones.',
      );
    }

    if (fullName === null) {
      errors.push('Los apellidos y nombres son obligatorios.');
    } else if (fullName.length > STUDENT_FULL_NAME_MAX_LENGTH) {
      errors.push(
        `Los apellidos y nombres no deben superar los ${STUDENT_FULL_NAME_MAX_LENGTH} caracteres.`,
      );
    }

    if (dni !== null && !STUDENT_DNI_PATTERN.test(dni)) {
      errors.push('El DNI debe tener exactamente 8 dígitos numéricos.');
    }

    if (email !== null) {
      if (email.length > STUDENT_EMAIL_MAX_LENGTH || !SIMPLE_EMAIL_PATTERN.test(email)) {
        errors.push('El correo electrónico no tiene un formato válido.');
      }
    }

    const existingByCode = normalizedCode !== null ? byCode.get(normalizedCode) : undefined;

    if (normalizedCode !== null) {
      if (seenCodesInFile.has(normalizedCode)) {
        errors.push(`El código ${normalizedCode} está repetido en el archivo.`);
      }
      if (existingByCode !== undefined && enrolledSet.has(existingByCode.id)) {
        errors.push(
          `El estudiante con código ${normalizedCode} ya está matriculado en este curso.`,
        );
      }
    }

    if (dni !== null && STUDENT_DNI_PATTERN.test(dni)) {
      if (seenDnisInFile.has(dni)) {
        errors.push('El DNI está repetido en el archivo.');
      }
      const existingByDni = byDni.get(dni);
      if (
        existingByDni !== undefined &&
        (normalizedCode === null || normalizeStudentCode(existingByDni.code) !== normalizedCode)
      ) {
        errors.push('El DNI ya está registrado para otro estudiante.');
      }
    }

    if (errors.length === 0 && normalizedCode !== null && fullName !== null) {
      seenCodesInFile.add(normalizedCode);
      if (dni !== null) {
        seenDnisInFile.add(dni);
      }

      const studentOrigin: 'NEW' | 'REUSED' = existingByCode !== undefined ? 'REUSED' : 'NEW';
      if (studentOrigin === 'NEW') {
        createdStudentsCount += 1;
      } else {
        reusedStudentsCount += 1;
      }

      validItems.push({
        rowNumber: row.rowNumber,
        code: normalizedCode,
        fullName,
        dni,
        email,
        studentOrigin,
        existingStudentId: existingByCode?.id ?? null,
      });

      analyzedRows.push({
        rowNumber: row.rowNumber,
        code: normalizedCode,
        fullName,
        status: 'VALID',
        studentOrigin,
        errors: [],
      });
    } else {
      analyzedRows.push({
        rowNumber: row.rowNumber,
        code: normalizedCode,
        fullName,
        status: 'INVALID',
        studentOrigin: null,
        errors,
      });
    }
  }

  return {
    rows: analyzedRows,
    validItems,
    validCount: validItems.length,
    invalidCount: analyzedRows.length - validItems.length,
    createdStudentsCount,
    reusedStudentsCount,
  };
}
