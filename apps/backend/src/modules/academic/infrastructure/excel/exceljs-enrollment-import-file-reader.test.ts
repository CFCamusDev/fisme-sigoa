import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildWorkbookBuffer } from '../../../../test/factories/xlsx-workbook.js';
import { ImportTemplateMismatchError, InvalidImportFileError } from '../../domain/errors/index.js';
import {
  ENROLLMENT_IMPORT_HEADERS,
  ExcelJsEnrollmentImportFileReader,
} from './exceljs-enrollment-import-file-reader.js';

describe('ExcelJsEnrollmentImportFileReader (HU-096, T-096-34)', () => {
  it('ignores the Instrucciones sheet in any case', async () => {
    const workbook = new ExcelJS.Workbook();
    const data = workbook.addWorksheet('Matrícula');
    data.addRow([...ENROLLMENT_IMPORT_HEADERS]);
    data.addRow(['2020001', 'Pérez Gómez, Ana', '70000001', 'ana@example.test']);
    const instructions = workbook.addWorksheet('instrucciones');
    instructions.addRow(['Guía de llenado']);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const reader = new ExcelJsEnrollmentImportFileReader();
    const rows = await reader.read(buffer);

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

  it('rejects two data sheets with a clear message listing them', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet1 = workbook.addWorksheet('Matrícula');
    sheet1.addRow([...ENROLLMENT_IMPORT_HEADERS]);
    workbook.addWorksheet('Oculta');
    workbook.addWorksheet('Instrucciones');
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const reader = new ExcelJsEnrollmentImportFileReader();
    await expect(reader.read(buffer)).rejects.toThrow(
      /una sola hoja de datos.*se encontraron 2: «Matrícula», «Oculta»/i,
    );
  });

  it('rejects a file with only the Instrucciones sheet', async () => {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('Instrucciones').addRow(['Solo guía']);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const reader = new ExcelJsEnrollmentImportFileReader();
    await expect(reader.read(buffer)).rejects.toThrow(InvalidImportFileError);
  });

  it('keeps rejecting wrong headers', async () => {
    const buffer = await buildWorkbookBuffer(
      ['Codigo', 'Nombres', 'DNI', 'Correo'],
      [['2020001', 'Ana', '70000001', 'ana@example.test']],
    );

    const reader = new ExcelJsEnrollmentImportFileReader();
    await expect(reader.read(buffer)).rejects.toThrow(ImportTemplateMismatchError);
  });
});
