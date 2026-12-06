import {
  COURSE_IMPORT_MAX_ROWS,
  registerCourseRequestSchema,
  type CourseImportRowDto,
} from '@sigoa/shared';
import { ImportTooManyRowsError } from '../errors/import-too-many-rows-error.js';
import { normalizeCourseCode } from './course-code.js';

export interface RawCourseImportRow {
  readonly rowNumber: number;
  readonly cycle: string | null;
  readonly code: string | null;
  readonly name: string | null;
  readonly credits: string | null;
}

export interface ValidCourseImportItem {
  readonly rowNumber: number;
  readonly cycle: number;
  readonly code: string;
  readonly name: string;
  readonly credits: number;
}

export interface CourseImportAnalysis {
  readonly rows: readonly CourseImportRowDto[];
  readonly validCourses: readonly ValidCourseImportItem[];
  readonly validCount: number;
  readonly invalidCount: number;
}

function parseIntegerCell(raw: string | null): {
  readonly value: number | null;
  readonly invalidFormat: boolean;
} {
  if (raw === null) {
    return { value: null, invalidFormat: false };
  }
  const trimmed = raw.trim();
  if (trimmed === '') {
    return { value: null, invalidFormat: false };
  }
  if (!/^-?\d+$/.test(trimmed)) {
    return { value: null, invalidFormat: true };
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed)) {
    return { value: null, invalidFormat: true };
  }
  return { value: parsed, invalidFormat: false };
}

/**
 * Analiza las filas leídas de un archivo Excel de cursos, validando formato,
 * rangos y unicidad de código dentro del archivo y contra el plan (HU-050, RS-074).
 */
export function analyzeCourseImport(input: {
  rows: readonly RawCourseImportRow[];
  existingCodes: readonly string[];
  maxRows?: number;
}): CourseImportAnalysis {
  const maxRows = input.maxRows ?? COURSE_IMPORT_MAX_ROWS;
  if (input.rows.length > maxRows) {
    throw new ImportTooManyRowsError(maxRows);
  }

  const existingSet = new Set(input.existingCodes.map(normalizeCourseCode));
  const seenInFile = new Set<string>();

  const analyzedRows: CourseImportRowDto[] = [];
  const validCourses: ValidCourseImportItem[] = [];

  for (const row of input.rows) {
    const errors: string[] = [];

    const cycleParsed = parseIntegerCell(row.cycle);
    const creditsParsed = parseIntegerCell(row.credits);
    const normalizedCode =
      row.code !== null && row.code.trim() !== '' ? normalizeCourseCode(row.code) : null;
    const trimmedName = row.name !== null && row.name.trim() !== '' ? row.name.trim() : null;

    if (cycleParsed.invalidFormat) {
      errors.push('El ciclo debe ser un número entero');
    }
    if (creditsParsed.invalidFormat) {
      errors.push('Los créditos deben ser un número entero');
    }

    const schemaResult = registerCourseRequestSchema.safeParse({
      cycle: cycleParsed.value ?? undefined,
      code: normalizedCode ?? undefined,
      name: trimmedName ?? undefined,
      credits: creditsParsed.value ?? undefined,
    });

    if (!schemaResult.success) {
      for (const issue of schemaResult.error.issues) {
        const field = issue.path[0];
        if (field === 'cycle' && cycleParsed.invalidFormat) {
          continue;
        }
        if (field === 'credits' && creditsParsed.invalidFormat) {
          continue;
        }
        errors.push(issue.message);
      }
    }

    if (normalizedCode !== null && schemaResult.success) {
      if (existingSet.has(normalizedCode)) {
        errors.push(`El código ${normalizedCode} ya existe en este plan de estudios.`);
      } else if (seenInFile.has(normalizedCode)) {
        errors.push(`El código ${normalizedCode} está repetido en el archivo.`);
      }
    } else if (normalizedCode !== null) {
      if (existingSet.has(normalizedCode)) {
        errors.push(`El código ${normalizedCode} ya existe en este plan de estudios.`);
      } else if (seenInFile.has(normalizedCode)) {
        errors.push(`El código ${normalizedCode} está repetido en el archivo.`);
      }
    }

    if (errors.length === 0 && schemaResult.success) {
      seenInFile.add(schemaResult.data.code);
      validCourses.push({
        rowNumber: row.rowNumber,
        cycle: schemaResult.data.cycle,
        code: schemaResult.data.code,
        name: schemaResult.data.name,
        credits: schemaResult.data.credits,
      });
      analyzedRows.push({
        rowNumber: row.rowNumber,
        status: 'VALID',
        cycle: schemaResult.data.cycle,
        code: schemaResult.data.code,
        name: schemaResult.data.name,
        credits: schemaResult.data.credits,
        errors: [],
      });
    } else {
      analyzedRows.push({
        rowNumber: row.rowNumber,
        status: 'INVALID',
        cycle: cycleParsed.value,
        code: normalizedCode,
        name: trimmedName,
        credits: creditsParsed.value,
        errors,
      });
    }
  }

  return {
    rows: analyzedRows,
    validCourses,
    validCount: validCourses.length,
    invalidCount: analyzedRows.length - validCourses.length,
  };
}
