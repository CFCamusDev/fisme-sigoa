import { COURSE_CREDITS_MAX, COURSE_CYCLE_MAX, COURSE_IMPORT_MAX_ROWS } from '@sigoa/shared';
import ExcelJS from 'exceljs';
import type { CourseImportTemplateBuilder } from '../../domain/ports/course-import-template-builder.js';
import { COURSE_IMPORT_HEADERS } from './exceljs-course-import-file-reader.js';

export class ExcelJsCourseImportTemplateBuilder implements CourseImportTemplateBuilder {
  public async build(): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const dataSheet = workbook.addWorksheet('Cursos');

    dataSheet.columns = [
      { header: COURSE_IMPORT_HEADERS[0], key: 'cycle', width: 12 },
      { header: COURSE_IMPORT_HEADERS[1], key: 'code', width: 18, style: { numFmt: '@' } },
      { header: COURSE_IMPORT_HEADERS[2], key: 'name', width: 42 },
      { header: COURSE_IMPORT_HEADERS[3], key: 'credits', width: 12 },
    ];

    dataSheet.getRow(1).font = { bold: true };
    dataSheet.getColumn(2).numFmt = '@';

    for (let rowIndex = 2; rowIndex <= COURSE_IMPORT_MAX_ROWS + 1; rowIndex += 1) {
      dataSheet.getCell(`A${rowIndex}`).dataValidation = {
        type: 'whole',
        operator: 'between',
        allowBlank: true,
        formulae: [1, COURSE_CYCLE_MAX],
        showErrorMessage: true,
        errorTitle: 'Ciclo inválido',
        error: `Ingresa un número entero entre 1 y ${COURSE_CYCLE_MAX}.`,
      };
      dataSheet.getCell(`D${rowIndex}`).dataValidation = {
        type: 'whole',
        operator: 'between',
        allowBlank: true,
        formulae: [1, COURSE_CREDITS_MAX],
        showErrorMessage: true,
        errorTitle: 'Créditos inválidos',
        error: `Ingresa un número entero entre 1 y ${COURSE_CREDITS_MAX}.`,
      };
    }

    const instructionsSheet = workbook.addWorksheet('Instrucciones');
    instructionsSheet.addRow(['Instrucciones de llenado']);
    instructionsSheet.getRow(1).font = { bold: true };
    instructionsSheet.addRow([
      `Ingresa hasta ${COURSE_IMPORT_MAX_ROWS} cursos en la hoja "Cursos" sin modificar los encabezados (Ciclo, Código, Nombre, Créditos).`,
    ]);
    instructionsSheet.addRow([
      'El archivo no debe superar los 2 MiB. La columna Código tiene formato de texto (@) y el sistema lo normaliza a mayúsculas.',
    ]);
    instructionsSheet.addRow([
      `Ciclo acepta enteros del 1 al ${COURSE_CYCLE_MAX}. Créditos acepta enteros del 1 al ${COURSE_CREDITS_MAX}.`,
    ]);
    instructionsSheet.addRow([]);
    instructionsSheet.addRow(['Ejemplo de fila válida (no se importa desde esta hoja):']);
    instructionsSheet.addRow([...COURSE_IMPORT_HEADERS]);
    instructionsSheet.addRow([1, 'SI-101', 'Algoritmos y Estructura de Datos', 4]);

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
  }
}
