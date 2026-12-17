import type ExcelJS from 'exceljs';
import { InvalidImportFileError } from '../../domain/errors/invalid-import-file-error.js';

const MAX_LISTED_SHEETS = 5;
const MAX_SHEET_NAME_LENGTH = 31;

function normalizeSheetName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

/**
 * Selects the single data worksheet from an import workbook, ignoring the
 * optional «Instrucciones» sheet regardless of casing, accents or whitespace.
 */
export function selectImportDataSheet(workbook: ExcelJS.Workbook): ExcelJS.Worksheet {
  const dataSheets = workbook.worksheets.filter(
    (sheet) => normalizeSheetName(sheet.name) !== 'instrucciones',
  );

  if (dataSheets.length === 0) {
    throw new InvalidImportFileError();
  }

  if (dataSheets.length > 1) {
    const names = dataSheets
      .slice(0, MAX_LISTED_SHEETS)
      .map((sheet) => `«${sheet.name.trim().slice(0, MAX_SHEET_NAME_LENGTH)}»`)
      .join(', ');
    throw new InvalidImportFileError(
      `El archivo debe tener una sola hoja de datos (además de «Instrucciones»); se encontraron ${dataSheets.length}: ${names}.`,
    );
  }

  return dataSheets[0]!;
}
