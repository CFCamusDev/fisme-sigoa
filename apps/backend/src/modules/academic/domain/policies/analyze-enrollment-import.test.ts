import { describe, expect, it } from 'vitest';
import { ImportTooManyRowsError } from '../errors/import-too-many-rows-error.js';
import {
  analyzeEnrollmentImport,
  ENROLLMENT_IMPORT_MAX_ROWS,
} from './analyze-enrollment-import.js';

describe('analyzeEnrollmentImport', () => {
  it('marks rows of already known codes as reused and omits personal data from preview rows', () => {
    const result = analyzeEnrollmentImport({
      rows: [
        {
          rowNumber: 2,
          code: ' tst-0001 ',
          fullName: 'Estudiante 1 Prueba',
          dni: null,
          email: null,
        },
        {
          rowNumber: 3,
          code: 'tst-0002',
          fullName: 'Estudiante 2 Prueba',
          dni: '10000002',
          email: 'estudiante2@example.test',
        },
      ],
      knownStudents: [{ id: 'stu-1', code: 'TST-0001', dni: '10000001' }],
      enrolledStudentIds: [],
    });

    expect(result.validCount).toBe(2);
    expect(result.invalidCount).toBe(0);
    expect(result.reusedStudentsCount).toBe(1);
    expect(result.createdStudentsCount).toBe(1);
    expect(result.rows[0]).toEqual({
      rowNumber: 2,
      code: 'TST-0001',
      fullName: 'Estudiante 1 Prueba',
      status: 'VALID',
      studentOrigin: 'REUSED',
      errors: [],
    });
    expect(result.rows[1]).toEqual({
      rowNumber: 3,
      code: 'TST-0002',
      fullName: 'Estudiante 2 Prueba',
      status: 'VALID',
      studentOrigin: 'NEW',
      errors: [],
    });
    expect(result.rows[1]).not.toHaveProperty('dni');
    expect(result.rows[1]).not.toHaveProperty('email');
  });

  it('rejects out-of-bounds code, fullName, invalid DNI lengths, and invalid email', () => {
    const result = analyzeEnrollmentImport({
      rows: [
        {
          rowNumber: 2,
          code: '123456789012345678901',
          fullName: 'A'.repeat(201),
          dni: '1234567',
          email: 'correo-invalido',
        },
        {
          rowNumber: 3,
          code: 'TST-0003',
          fullName: 'Estudiante 3 Prueba',
          dni: '123456789',
          email: null,
        },
      ],
      knownStudents: [],
      enrolledStudentIds: [],
    });

    expect(result.validCount).toBe(0);
    expect(result.invalidCount).toBe(2);
    expect(result.rows[0]?.errors).toHaveLength(4);
    expect(result.rows[1]?.errors).toContain('El DNI debe tener exactamente 8 dígitos numéricos.');
  });

  it('rejects duplicate codes and duplicate DNIs within the same file', () => {
    const result = analyzeEnrollmentImport({
      rows: [
        {
          rowNumber: 2,
          code: 'TST-0001',
          fullName: 'Estudiante 1 Prueba',
          dni: '10000001',
          email: null,
        },
        {
          rowNumber: 3,
          code: 'tst-0001',
          fullName: 'Estudiante 1 Repetido',
          dni: null,
          email: null,
        },
        {
          rowNumber: 4,
          code: 'TST-0002',
          fullName: 'Estudiante 2 Prueba',
          dni: '10000001',
          email: null,
        },
      ],
      knownStudents: [],
      enrolledStudentIds: [],
    });

    expect(result.validCount).toBe(1);
    expect(result.invalidCount).toBe(2);
    expect(result.rows[1]?.errors).toContain('El código TST-0001 está repetido en el archivo.');
    expect(result.rows[2]?.errors).toContain('El DNI está repetido en el archivo.');
  });

  it('rejects students already enrolled in the offering and DNIs belonging to another student without revealing the owner', () => {
    const result = analyzeEnrollmentImport({
      rows: [
        {
          rowNumber: 2,
          code: 'TST-0001',
          fullName: 'Estudiante 1 Prueba',
          dni: null,
          email: null,
        },
        {
          rowNumber: 3,
          code: 'TST-0002',
          fullName: 'Estudiante 2 Prueba',
          dni: '10000099',
          email: null,
        },
      ],
      knownStudents: [
        { id: 'stu-1', code: 'TST-0001', dni: '10000001' },
        { id: 'stu-99', code: 'TST-0099', dni: '10000099' },
      ],
      enrolledStudentIds: ['stu-1'],
    });

    expect(result.validCount).toBe(0);
    expect(result.invalidCount).toBe(2);
    expect(result.rows[0]?.errors).toContain(
      'El estudiante con código TST-0001 ya está matriculado en este curso.',
    );
    expect(result.rows[1]?.errors).toEqual(['El DNI ya está registrado para otro estudiante.']);
    expect(result.rows[1]?.errors[0]).not.toContain('TST-0099');
  });

  it('throws ImportTooManyRowsError when rows exceed the maximum allowed', () => {
    const rows = Array.from({ length: ENROLLMENT_IMPORT_MAX_ROWS + 1 }, (_, index) => ({
      rowNumber: index + 2,
      code: `TST-${String(index + 1).padStart(4, '0')}`,
      fullName: `Estudiante ${index + 1} Prueba`,
      dni: null,
      email: null,
    }));

    expect(() =>
      analyzeEnrollmentImport({
        rows,
        knownStudents: [],
        enrolledStudentIds: [],
      }),
    ).toThrow(ImportTooManyRowsError);
  });
});
