import { COURSE_IMPORT_MAX_ROWS } from '@sigoa/shared';
import ExcelJS from 'exceljs';
import { ImportTemplateMismatchError } from '../../domain/errors/import-template-mismatch-error.js';
import { ImportTooManyRowsError } from '../../domain/errors/import-too-many-rows-error.js';
import { InvalidImportFileError } from '../../domain/errors/invalid-import-file-error.js';
import type { RawCourseImportRow } from '../../domain/policies/analyze-course-import.js';
import type { CourseImportFileReader } from '../../domain/ports/course-import-file-reader.js';
import { ConcurrencyLimiter } from './concurrency-limiter.js';

const DEFAULT_MAX_CONCURRENT_READS = 2;
const DEFAULT_READ_TIMEOUT_MS = 5_000;

export const COURSE_IMPORT_HEADERS = ['Ciclo', 'Código', 'Nombre', 'Créditos'] as const;

function hasZipSignature(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

function cellValueToText(value: ExcelJS.CellValue): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      const joined = value.richText
        .map((part) => part.text ?? '')
        .join('')
        .trim();
      return joined === '' ? null : joined;
    }
    if ('formula' in value || 'sharedFormula' in value) {
      const formulaValue = value as { formula?: string; result?: unknown };
      if (formulaValue.result !== undefined && formulaValue.result !== null) {
        if (typeof formulaValue.result === 'object' && 'error' in formulaValue.result) {
          return null;
        }
        return cellValueToText(formulaValue.result as ExcelJS.CellValue);
      }
      if (typeof formulaValue.formula === 'string') {
        const raw = `=${formulaValue.formula}`.trim();
        return raw === '=' ? null : raw;
      }
      return null;
    }
    if ('text' in value) {
      const text = String(value.text ?? '').trim();
      return text === '' ? null : text;
    }
    if ('hyperlink' in value) {
      const link = String(value.hyperlink ?? '').trim();
      return link === '' ? null : link;
    }
    if ('error' in value) {
      return null;
    }
  }
  return null;
}

export interface ExcelJsCourseReaderOptions {
  readonly limiter?: ConcurrencyLimiter;
  readonly timeoutMs?: number;
  readonly maxRows?: number;
}

export class ExcelJsCourseImportFileReader implements CourseImportFileReader {
  private readonly limiter: ConcurrencyLimiter;
  private readonly timeoutMs: number;
  private readonly maxRows: number;

  constructor(options: ExcelJsCourseReaderOptions = {}) {
    this.limiter = options.limiter ?? new ConcurrencyLimiter(DEFAULT_MAX_CONCURRENT_READS);
    this.timeoutMs = options.timeoutMs ?? DEFAULT_READ_TIMEOUT_MS;
    this.maxRows = options.maxRows ?? COURSE_IMPORT_MAX_ROWS;
  }

  public async read(buffer: Buffer): Promise<readonly RawCourseImportRow[]> {
    if (!hasZipSignature(buffer)) {
      throw new InvalidImportFileError();
    }

    return this.limiter.run(() => this.readWithTimeout(buffer));
  }

  private async readWithTimeout(buffer: Buffer): Promise<readonly RawCourseImportRow[]> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(
          new InvalidImportFileError('La lectura del archivo superó el tiempo máximo permitido.'),
        );
      }, this.timeoutMs);
    });

    try {
      return await Promise.race([this.parseWorkbook(buffer), timeoutPromise]);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }

  private async parseWorkbook(buffer: Buffer): Promise<readonly RawCourseImportRow[]> {
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    } catch {
      throw new InvalidImportFileError();
    }

    if (workbook.worksheets.length !== 1) {
      throw new InvalidImportFileError(
        'El archivo Excel debe contener exactamente una hoja con la plantilla de cursos.',
      );
    }

    const worksheet = workbook.worksheets[0];
    if (!worksheet || worksheet.actualRowCount === 0) {
      throw new InvalidImportFileError();
    }

    const headerRow = worksheet.getRow(1);
    const actualHeaders = COURSE_IMPORT_HEADERS.map((_, index) =>
      cellValueToText(headerRow.getCell(index + 1).value),
    );
    const extraHeader = cellValueToText(headerRow.getCell(COURSE_IMPORT_HEADERS.length + 1).value);
    const matches =
      extraHeader === null &&
      COURSE_IMPORT_HEADERS.every((header, index) => actualHeaders[index] === header);

    if (!matches) {
      throw new ImportTemplateMismatchError();
    }

    const rows: RawCourseImportRow[] = [];
    for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      const row = worksheet.getRow(rowNumber);
      const cycle = cellValueToText(row.getCell(1).value);
      const code = cellValueToText(row.getCell(2).value);
      const name = cellValueToText(row.getCell(3).value);
      const credits = cellValueToText(row.getCell(4).value);

      if (cycle === null && code === null && name === null && credits === null) {
        continue;
      }

      if (rows.length >= this.maxRows) {
        throw new ImportTooManyRowsError(this.maxRows);
      }

      rows.push({
        rowNumber,
        cycle,
        code,
        name,
        credits,
      });
    }

    return rows;
  }
}
