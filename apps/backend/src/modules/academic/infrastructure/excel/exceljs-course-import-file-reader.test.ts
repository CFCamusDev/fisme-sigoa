import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildWorkbookBuffer } from '../../../../test/factories/xlsx-workbook.js';
import {
  ImportTemplateMismatchError,
  ImportTooManyRowsError,
  InvalidImportFileError,
} from '../../domain/errors/index.js';
import { ConcurrencyLimiter } from './concurrency-limiter.js';
import {
  COURSE_IMPORT_HEADERS,
  ExcelJsCourseImportFileReader,
} from './exceljs-course-import-file-reader.js';

describe('ExcelJsCourseImportFileReader', () => {
  it('reads the template rows', async () => {
    const buffer = await buildWorkbookBuffer(COURSE_IMPORT_HEADERS, [
      [1, 'SI-101', 'Algoritmos', 4],
      [2, 'SI-201', { formula: '1+1', result: 'Base de Datos' }, 4],
    ]);

    const reader = new ExcelJsCourseImportFileReader();
    const rows = await reader.read(buffer);

    expect(rows).toEqual([
      {
        rowNumber: 2,
        cycle: '1',
        code: 'SI-101',
        name: 'Algoritmos',
        credits: '4',
      },
      {
        rowNumber: 3,
        cycle: '2',
        code: 'SI-201',
        name: 'Base de Datos',
        credits: '4',
      },
    ]);
  });

  it('rejects a file without zip signature', async () => {
    const reader = new ExcelJsCourseImportFileReader();

    await expect(reader.read(Buffer.from('not-a-zip-file'))).rejects.toThrow(
      InvalidImportFileError,
    );
  });

  it('rejects different headers', async () => {
    const buffer = await buildWorkbookBuffer(
      ['Ciclo', 'Codigo', 'Nombre', 'Creditos'],
      [[1, 'SI-101', 'Algoritmos', 4]],
    );

    const reader = new ExcelJsCourseImportFileReader();
    await expect(reader.read(buffer)).rejects.toThrow(ImportTemplateMismatchError);
  });

  it('rejects multiple worksheets', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet1 = workbook.addWorksheet('Cursos');
    sheet1.addRow([...COURSE_IMPORT_HEADERS]);
    sheet1.addRow([1, 'SI-101', 'Algoritmos', 4]);
    workbook.addWorksheet('Extra');
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const reader = new ExcelJsCourseImportFileReader();
    await expect(reader.read(buffer)).rejects.toThrow(
      /una sola hoja de datos.*se encontraron 2: «Cursos», «Extra»/i,
    );
  });

  it('ignores the Instrucciones sheet in any case', async () => {
    const workbook = new ExcelJS.Workbook();
    const instructions = workbook.addWorksheet('  INSTRUCCIÓNES ');
    instructions.addRow(['Guía de llenado']);
    const data = workbook.addWorksheet('Cursos');
    data.addRow([...COURSE_IMPORT_HEADERS]);
    data.addRow([1, 'SI-101', 'Algoritmos', 4]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const reader = new ExcelJsCourseImportFileReader();
    const rows = await reader.read(buffer);

    expect(rows).toEqual([
      { rowNumber: 2, cycle: '1', code: 'SI-101', name: 'Algoritmos', credits: '4' },
    ]);
  });

  it('rejects a file with only the Instrucciones sheet', async () => {
    const workbook = new ExcelJS.Workbook();
    const instructions = workbook.addWorksheet('Instrucciones');
    instructions.addRow(['Solo instrucciones']);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const reader = new ExcelJsCourseImportFileReader();
    await expect(reader.read(buffer)).rejects.toThrow(InvalidImportFileError);
  });

  it('rejects more than 500 rows', async () => {
    const dataRows = Array.from({ length: 501 }, (_, index) => [
      1,
      `SI-${100 + index}`,
      `Curso ${index + 1}`,
      3,
    ]);
    const buffer = await buildWorkbookBuffer(COURSE_IMPORT_HEADERS, dataRows);

    const reader = new ExcelJsCourseImportFileReader();
    await expect(reader.read(buffer)).rejects.toThrow(ImportTooManyRowsError);
  });

  it('skips empty rows', async () => {
    const buffer = await buildWorkbookBuffer(COURSE_IMPORT_HEADERS, [
      [1, 'SI-101', 'Algoritmos', 4],
      [null, null, null, null],
      ['', ' ', '', null],
      [2, 'SI-201', 'Base de Datos', 4],
    ]);

    const reader = new ExcelJsCourseImportFileReader();
    const rows = await reader.read(buffer);

    expect(rows).toEqual([
      { rowNumber: 2, cycle: '1', code: 'SI-101', name: 'Algoritmos', credits: '4' },
      { rowNumber: 5, cycle: '2', code: 'SI-201', name: 'Base de Datos', credits: '4' },
    ]);
  });

  it('limits concurrent reads', async () => {
    const limiter = new ConcurrencyLimiter(2);
    let active = 0;
    let maxObserved = 0;

    const releaseCallbacks: Array<() => void> = [];

    const tasks = Array.from({ length: 5 }, () =>
      limiter.run(async () => {
        active += 1;
        maxObserved = Math.max(maxObserved, active);
        await new Promise<void>((resolve) => {
          releaseCallbacks.push(resolve);
        });
        active -= 1;
      }),
    );

    await Promise.resolve();
    expect(active).toBe(2);

    while (releaseCallbacks.length > 0 || active > 0) {
      const next = releaseCallbacks.shift();
      if (next) {
        next();
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    await Promise.all(tasks);
    expect(maxObserved).toBe(2);
  });
});
