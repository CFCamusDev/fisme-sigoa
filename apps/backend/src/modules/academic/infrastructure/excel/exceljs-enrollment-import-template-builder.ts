import ExcelJS from 'exceljs';
import { ENROLLMENT_IMPORT_MAX_ROWS } from '../../domain/policies/analyze-enrollment-import.js';
import type { EnrollmentImportTemplateBuilder } from '../../domain/ports/enrollment-import-template-builder.js';
import { ENROLLMENT_IMPORT_HEADERS } from './exceljs-enrollment-import-file-reader.js';

export class ExcelJsEnrollmentImportTemplateBuilder implements EnrollmentImportTemplateBuilder {
  public async build(): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const dataSheet = workbook.addWorksheet('Matrícula');

    dataSheet.columns = [
      { header: ENROLLMENT_IMPORT_HEADERS[0], key: 'code', width: 18, style: { numFmt: '@' } },
      { header: ENROLLMENT_IMPORT_HEADERS[1], key: 'fullName', width: 42 },
      { header: ENROLLMENT_IMPORT_HEADERS[2], key: 'dni', width: 14, style: { numFmt: '@' } },
      { header: ENROLLMENT_IMPORT_HEADERS[3], key: 'email', width: 32 },
    ];

    dataSheet.getRow(1).font = { bold: true };
    dataSheet.getColumn(1).numFmt = '@';
    dataSheet.getColumn(3).numFmt = '@';

    const instructionsSheet = workbook.addWorksheet('Instrucciones');
    instructionsSheet.addRow(['Instrucciones de llenado']);
    instructionsSheet.getRow(1).font = { bold: true };
    instructionsSheet.addRow([
      `Ingresa hasta ${ENROLLMENT_IMPORT_MAX_ROWS} estudiantes en la hoja "Matrícula" sin modificar los encabezados (Código, Apellidos y nombres, DNI, Correo).`,
    ]);
    instructionsSheet.addRow([
      'El archivo no debe superar los 2 MiB. Código y Apellidos y nombres son obligatorios; DNI (8 dígitos) y Correo son opcionales.',
    ]);
    instructionsSheet.addRow([
      'Las columnas Código y DNI tienen formato de texto (@) para conservar ceros iniciales. El código se normaliza a mayúsculas.',
    ]);
    instructionsSheet.addRow([]);
    instructionsSheet.addRow(['Ejemplo de fila válida (no se importa desde esta hoja):']);
    instructionsSheet.addRow([...ENROLLMENT_IMPORT_HEADERS]);
    instructionsSheet.addRow([
      'TST-0001',
      'Estudiante 1 Prueba',
      '00000001',
      'estudiante1@example.test',
    ]);

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
  }
}
