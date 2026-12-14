import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { ExcelJsCourseImportFileReader } from './exceljs-course-import-file-reader.js';
import { ExcelJsCourseImportTemplateBuilder } from './exceljs-course-import-template-builder.js';
import { ExcelJsEnrollmentImportFileReader } from './exceljs-enrollment-import-file-reader.js';
import { ExcelJsEnrollmentImportTemplateBuilder } from './exceljs-enrollment-import-template-builder.js';

describe('Import templates roundtrip (ExcelJS real, HU-096, T-096-35)', () => {
  it('imports the generated courses template unchanged after filling row 2', async () => {
    const builder = new ExcelJsCourseImportTemplateBuilder();
    const templateBuffer = await builder.build();

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(templateBuffer as unknown as ArrayBuffer);
    const dataSheet = workbook.getWorksheet('Cursos');
    expect(dataSheet).toBeDefined();
    dataSheet!.getRow(2).values = [1, 'SI-101', 'Algoritmos', 4];

    const filledBuffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const reader = new ExcelJsCourseImportFileReader();
    const rows = await reader.read(filledBuffer);

    expect(rows).toEqual([
      {
        rowNumber: 2,
        cycle: '1',
        code: 'SI-101',
        name: 'Algoritmos',
        credits: '4',
      },
    ]);
  });

  it('imports the generated enrollment template unchanged after filling row 2', async () => {
    const builder = new ExcelJsEnrollmentImportTemplateBuilder();
    const templateBuffer = await builder.build();

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(templateBuffer as unknown as ArrayBuffer);
    const dataSheet = workbook.getWorksheet('Matrícula');
    expect(dataSheet).toBeDefined();
    dataSheet!.getRow(2).values = ['2020001', 'Pérez Gómez, Ana', '70000001', 'ana@example.test'];

    const filledBuffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const reader = new ExcelJsEnrollmentImportFileReader();
    const rows = await reader.read(filledBuffer);

    expect(rows).toEqual([
      {
        rowNumber: 2,
        code: '2020001',
        fullName: 'Pérez Gómez, Ana',
        dni: '70000001',
        email: 'ana@example.test',
      },
    ]);
  });
});
