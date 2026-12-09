import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  COURSE_IMPORT_HEADERS,
  ExcelJsCourseImportFileReader,
} from './exceljs-course-import-file-reader.js';
import { ExcelJsCourseImportTemplateBuilder } from './exceljs-course-import-template-builder.js';

describe('ExcelJsCourseImportTemplateBuilder', () => {
  it('writes only the exact headers in the data sheet', async () => {
    const builder = new ExcelJsCourseImportTemplateBuilder();
    const buffer = await builder.build();

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

    const dataSheet = workbook.worksheets[0];
    expect(dataSheet?.name).toBe('Cursos');
    expect(dataSheet?.actualRowCount).toBe(1);
    expect([
      dataSheet?.getRow(1).getCell(1).value,
      dataSheet?.getRow(1).getCell(2).value,
      dataSheet?.getRow(1).getCell(3).value,
      dataSheet?.getRow(1).getCell(4).value,
    ]).toEqual([...COURSE_IMPORT_HEADERS]);
  });

  it('puts the example in the instructions sheet', async () => {
    const builder = new ExcelJsCourseImportTemplateBuilder();
    const buffer = await builder.build();

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

    const instructionsSheet = workbook.worksheets[1];
    expect(instructionsSheet?.name).toBe('Instrucciones');
    expect(instructionsSheet?.actualRowCount).toBeGreaterThanOrEqual(7);
  });

  it('produces a file the reader accepts as an empty import', async () => {
    const builder = new ExcelJsCourseImportTemplateBuilder();
    const buffer = await builder.build();

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    workbook.removeWorksheet(workbook.worksheets[1]!.id);
    const singleSheetBuffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const reader = new ExcelJsCourseImportFileReader();
    const rows = await reader.read(singleSheetBuffer);
    expect(rows).toEqual([]);
  });
});
